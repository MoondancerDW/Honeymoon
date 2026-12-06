export const dayTicks = 24000;
const minutesPerDay = 1440;
const millisecondsPerGameMinute = 2000;
const millisecondsPerWallMinute = 60_000;
export const tickMilliseconds = minutesPerDay * millisecondsPerGameMinute / dayTicks;
const realTickMilliseconds = minutesPerDay * millisecondsPerWallMinute / dayTicks;
export const clockModes = Object.freeze(['fast','frozen','real']);

export function clockMode(state) {
  return clockModes.includes(state?.mode) ? state.mode : state?.frozen ? 'frozen' : 'fast';
}

export function growthTicksPerSecond(mode) {
  if (mode==='frozen') return 0;
  // Vanilla runs 20 tick/s. Fast mode halves simulation speed, and server
  // wall time stretches each game minute by another factor of 30.
  return mode==='real' ? 10 * millisecondsPerGameMinute / millisecondsPerWallMinute : 10;
}

export function clockTick(state, elapsed) {
  const mode=clockMode(state);
  const step=mode==='frozen' ? 0 : Math.max(0,elapsed)/(mode==='real' ? realTickMilliseconds : tickMilliseconds);
  return (state.tick+step)%dayTicks;
}

export function serverWallTick(epoch) {
  const time=new Date(epoch);
  const minutes=time.getHours()*60+time.getMinutes()+time.getSeconds()/60+time.getMilliseconds()/60_000;
  return ((minutes-360+minutesPerDay)%minutesPerDay)*dayTicks/minutesPerDay;
}

export function formatClock(tick) {
  const minutes = (Math.floor(tick * minutesPerDay / dayTicks + 1e-8) + 360) % minutesPerDay;
  return [Math.floor(minutes / 60), minutes % 60].map(part => String(part).padStart(2, '0')).join(':');
}

export function tickFromTime(time) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const [hours, minutes] = time.split(':').map(Number);
  return Math.ceil(((hours * 60 + minutes - 360 + minutesPerDay) % minutesPerDay) * dayTicks / minutesPerDay);
}
