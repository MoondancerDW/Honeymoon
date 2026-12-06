# Lilium Moonlight в Docker

Нужны Linux с Docker Engine и Compose v2, Python 3.11+, curl, OpenSSL 3 и tar. Для загрузки ресурсов нужно около 15 ГиБ свободного места. Игра и поток событий используют один TCP-порт. Minecraft, Java и Tailscale на сервере не нужны.

## Установка

1. Распакуйте архив в отдельную папку и дальше работайте из неё.

   ```sh
   sudo install -d -m 755 /opt/honeymoon
   sudo tar -xzf Honeymoon-Docker-Build-43.tar.gz -C /opt/honeymoon --strip-components=1
   cd /opt/honeymoon
   sudo cp .env.example .env
   sudoedit .env
   ```
2. Укажите в `.env` `HONEYMOON_PUBLIC_URL=http://ВАШ_IP:4173`. Если меняете `HONEYMOON_HOST_PORT`, укажите тот же порт в адресе. Для домена и HTTPS укажите `https://game.example.org`, установите `HONEYMOON_BIND_ADDRESS=127.0.0.1` и настройте обратный прокси на `127.0.0.1:4173`. Включён пример для Caddy. Откройте в сетевом экране только нужные игровые порты. Для HTTPS через Caddy обычно это 80 и 443. В `TZ` задайте часовой пояс игрового сервера.
3. Скачайте ресурсы карты одной командой. Она проверит SHA‑256 опубликованных файлов и подготовит `generated/`.

   ```sh
   sudo python3 ops/fetch-assets.py
   ```

4. Для переноса действующего мира распакуйте в эту же папку закрытый архив переноса до первого запуска. Для пустого сервера этот шаг пропустите. Установите права на `data` согласно `HONEYMOON_UID` и `HONEYMOON_GID` из `.env`, по умолчанию оба `1000`.

   ```sh
   sudo chown -R 1000:1000 data private-media
   sudo chmod 700 data
   sudo docker compose up -d --build --wait
   sudo docker compose ps
   ```

Проверка снаружи выполняется запросом `GET /api/build`, он возвращает номер сборки. Журнал запуска доступен через `sudo docker compose logs -f game`. Чтобы применить изменения `.env`, выполните `sudo docker compose up -d --force-recreate --wait game`.

## Первый вход и перенос игроков

```sh
sudo docker compose exec game node /app/deploy/docker/admin.mjs 'Имя владельца'
```

Команда выдаёт одноразовую ссылку владельца, действующую час. Дальше приглашения выдаются в игре. Отдельный порт владельца доступен внутри контейнера. При переносе живого мира останутся профили, инвентари, изменения карты и журналы в состоянии на момент снимка. Браузеру на новом адресе понадобится новый код привязки устройства к прежнему профилю. Перед сменой адреса можно снять свежий снимок, чтобы включить последние изменения.

## Патчи

Загрузите файл `.hmp` по SFTP в `updates/` и выполните `sudo python3 ops/update.py apply updates/ИМЯ.hmp`. Файл содержит полную новую версию программы. Скрипт проверяет подпись и контрольные суммы, сохраняет `data/`, запускает проверочный контейнер, переключает версию и проверяет её запуск. Если запуск завершится ошибкой, скрипт восстанавливает прежнюю версию. Копии хранятся в `update-backups/`. Во время переключения будет короткая пауза.

Для установки сразу после загрузки на сервере с systemd разместите установку по пути `/opt/honeymoon` и включите таймер:

```sh
sudo install -m 644 ops/honeymoon-update.service ops/honeymoon-update.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now honeymoon-update.timer
```

Оставьте `ops/`, `.env`, `compose.yaml` и `versions/` под управлением root. Выдайте учётной записи SFTP право записи только в `updates/`. Загружайте файл с окончанием `.hmp.part`, после успешной загрузки переименуйте его в `.hmp`. Таймер проверяет папку раз в минуту. Результат виден в `journalctl -u honeymoon-update.service` и `update-results/`. Для изменений самого Docker-образа, файлов Compose или набора ресурсов потребуется отдельная установка по инструкции к выпуску.

## Данные и резервные копии

`current` указывает на активную версию в `versions/`. Карта и ресурсы лежат в `generated/`, игровая база, ключ владельца, резервные копии мира и журналы — в `data/`. Личная музыка при переносе находится в `private-media/`. Для серверного архива остановите контейнер, сохраните `data/` в закрытое хранилище и запустите контейнер снова. Команда игры `/backup` делает копию мира без остановки.

[Docker Compose](https://docs.docker.com/reference/compose-file/services/) · [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)
