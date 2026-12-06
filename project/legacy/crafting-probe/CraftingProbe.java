import java.io.IOException;
import java.io.PrintWriter;
import java.lang.instrument.Instrumentation;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.List;

public final class CraftingProbe {
    private static final String SHAPED_ORE = "net.minecraftforge.oredict.ShapedOreRecipe";
    private static final String SHAPELESS_ORE = "net.minecraftforge.oredict.ShapelessOreRecipe";

    public static void premain(String output, Instrumentation instrumentation) {
        Thread worker = new Thread(() -> {
            try {
                for (int attempt = 0; attempt < 1200; attempt++) {
                    for (Class<?> type : instrumentation.getAllLoadedClasses()) {
                        if (!type.getName().equals("cpw.mods.fml.common.Loader")) continue;
                        ClassLoader classes = type.getClassLoader();
                        Class<?> states = classes.loadClass("cpw.mods.fml.common.LoaderState");
                        Object loader = type.getMethod("instance").invoke(null);
                        if (!Boolean.TRUE.equals(type.getMethod("hasReachedState", states)
                                .invoke(loader, states.getField("AVAILABLE").get(null)))) continue;
                        Thread.sleep(1000);
                        new CraftingProbe(classes).write(output, type, loader);
                        System.exit(0);
                    }
                    Thread.sleep(100);
                }
                throw new IllegalStateException("Forge never reached AVAILABLE");
            } catch (Throwable problem) {
                problem.printStackTrace();
                System.exit(1);
            }
        }, "Honeymoon crafting registry");
        worker.setDaemon(true);
        worker.start();
    }

    private final Class<?> manager;
    private final Class<?> itemBlock;
    private final Constructor<?> newStack;
    private final Method nbtType;
    private final Method nbtName;
    private final Method recipeResult;
    private final Field stackCount;
    private final Field stackId;
    private final Method stackDamage;
    private final Method stackItem;
    private final Method stackTag;
    private final Field itemRegistry;
    private final Method itemRepairable;
    private final Method itemName;
    private final Method itemContainer;
    private final Method itemMaxDamage;

    private CraftingProbe(ClassLoader classes) throws ReflectiveOperationException {
        manager = classes.loadClass("wn");
        itemBlock = classes.loadClass("vq");
        Class<?> stack = classes.loadClass("ur");
        newStack = stack.getConstructor(int.class, int.class, int.class);
        Class<?> tag = classes.loadClass("cd");
        nbtType = tag.getMethod("a");
        nbtName = tag.getMethod("e");
        Class<?> item = classes.loadClass("up");
        recipeResult = classes.loadClass("wp").getMethod("b");
        stackCount = stack.getField("a");
        stackId = stack.getField("c");
        stackDamage = stack.getMethod("j");
        stackItem = stack.getMethod("b");
        stackTag = stack.getMethod("p");
        itemRegistry = item.getField("e");
        itemRepairable = item.getMethod("isRepairable");
        itemName = item.getMethod("a");
        itemContainer = item.getMethod("getContainerItemStack", stack);
        itemMaxDamage = item.getMethod("m");
    }

    private static Object field(Object value, String name) throws ReflectiveOperationException {
        Field field = value.getClass().getDeclaredField(name);
        field.setAccessible(true);
        return field.get(value);
    }

    private static String quote(String value) {
        StringBuilder text = new StringBuilder("\"");
        for (char c : value.toCharArray()) {
            if (c == '"' || c == '\\') text.append('\\').append(c);
            else if (c < 32) text.append(String.format("\\u%04x", (int)c));
            else text.append(c);
        }
        return text.append('"').toString();
    }

    private static String array(List<String> values) {
        return "[" + String.join(",", values) + "]";
    }

    private String nbt(Object value) throws ReflectiveOperationException {
        switch ((Byte)nbtType.invoke(value)) {
            case 4:
                return "{\"$nbt\":\"long\",\"value\":" + quote(String.valueOf(field(value, "a"))) + "}";
            case 7:
                return "{\"$nbt\":\"bytes\",\"base64\":" +
                    quote(Base64.getEncoder().encodeToString((byte[])field(value, "a"))) + "}";
            case 8:
                return quote((String)field(value, "a"));
            case 9:
                List<String> contents = new ArrayList<>();
                List<?> tags = (List<?>)field(value, "a");
                for (Object tag : tags) contents.add(nbt(tag));
                return array(contents);
            case 10:
                List<String> fields = new ArrayList<>();
                for (Object tag : ((java.util.Map<?, ?>)field(value, "a")).values()) {
                    fields.add(quote((String)nbtName.invoke(tag)) + ":" + nbt(tag));
                }
                Collections.sort(fields);
                return "{" + String.join(",", fields) + "}";
            case 11:
                int[] ints = (int[])field(value, "a");
                ByteBuffer packed = ByteBuffer.allocate(ints.length * 4);
                for (int number : ints) packed.putInt(number);
                return "{\"$nbt\":\"ints\",\"base64\":" +
                    quote(Base64.getEncoder().encodeToString(packed.array())) + "}";
            default:
                return String.valueOf(field(value, "a"));
        }
    }

    private String item(Object value, boolean includeContainer) throws ReflectiveOperationException {
        if (value == null) return "null";
        Object nativeItem = stackItem.invoke(value);
        int id = stackId.getInt(value);
        int damage = (Integer)stackDamage.invoke(value);
        int count = stackCount.getInt(value);
        String result = "{\"id\":" + id + ",\"meta\":" + damage + ",\"count\":" + count;
        if (nativeItem == null) return result + ",\"unknown\":true}";
        result += ",\"block\":" + itemBlock.isInstance(nativeItem) + ",\"name\":" +
            quote(String.valueOf(itemName.invoke(nativeItem))) + ",\"class\":" +
            quote(nativeItem.getClass().getName()) + ",\"maxDamage\":" + itemMaxDamage.invoke(nativeItem);
        Object tag = stackTag.invoke(value);
        if (tag != null) result += ",\"nbt\":" + nbt(tag);
        if (includeContainer) {
            int sampleDamage = damage < 0 || damage == 32767 ? 0 : damage;
            Object sample = sampleDamage == damage ? value : newStack.newInstance(id, 1, sampleDamage);
            Object remainder = itemContainer.invoke(nativeItem, sample);
            if (remainder != null) {
                int limit = (Integer)itemMaxDamage.invoke(nativeItem);
                if (limit > 0 && stackId.getInt(remainder) == id &&
                        (Integer)stackDamage.invoke(remainder) == sampleDamage + 1) {
                    result += ",\"wear\":{\"wear\":1,\"maxDamage\":" + limit;
                    Object spent = itemContainer.invoke(nativeItem, newStack.newInstance(id, 1, limit));
                    if (spent != null && stackId.getInt(spent) != id) {
                        result += ",\"empty\":" + item(spent, false);
                    }
                    result += "}";
                } else {
                    result += ",\"remainder\":" + item(remainder, false);
                }
            }
        }
        return result + "}";
    }

    private String ingredient(Object value) throws ReflectiveOperationException {
        if (value instanceof List<?>) {
            List<String> alternatives = new ArrayList<>();
            for (Object member : (List<?>)value) alternatives.add(item(member, true));
            return array(alternatives);
        }
        return item(value, true);
    }

    private String recipe(Object recipe) throws ReflectiveOperationException {
        String kind = recipe.getClass().getName();
        int width = 0;
        int height = 0;
        boolean mirrored = true;
        boolean copyTag = false;
        List<?> source;
        switch (kind) {
            case "wq":
                width = (Integer)field(recipe, "b");
                height = (Integer)field(recipe, "c");
                source = Arrays.asList((Object[])field(recipe, "d"));
                copyTag = (Boolean)field(recipe, "f");
                break;
            case "wr":
                source = (List<?>)field(recipe, "b");
                break;
            case SHAPED_ORE:
                width = (Integer)field(recipe, "width");
                height = (Integer)field(recipe, "height");
                source = Arrays.asList((Object[])field(recipe, "input"));
                mirrored = (Boolean)field(recipe, "mirrored");
                break;
            case SHAPELESS_ORE:
                source = (List<?>)field(recipe, "input");
                break;
            default:
                return "{\"class\":" + quote(kind) + ",\"special\":true,\"output\":" +
                    item(recipeResult.invoke(recipe), false) + "}";
        }
        List<String> inputs = new ArrayList<>();
        for (Object value : source) inputs.add(ingredient(value));
        return "{\"class\":" + quote(kind) +
            (width > 0 ? ",\"size\":[" + width + "," + height + "]" : "") +
            (copyTag ? ",\"copyNbt\":true" : "") + (!mirrored ? ",\"mirror\":false" : "") +
            ",\"inputs\":" + array(inputs) + ",\"output\":" + item(recipeResult.invoke(recipe), false) + "}";
    }

    private void write(String output, Class<?> loaderType, Object loader)
            throws ReflectiveOperationException, IOException {
        Object crafting = manager.getMethod("a").invoke(null);
        List<?> recipes = (List<?>)manager.getMethod("b").invoke(crafting);
        List<String> mods = new ArrayList<>();
        for (Object mod : (List<?>)loaderType.getMethod("getActiveModList").invoke(loader)) {
            mods.add(quote(String.valueOf(mod.getClass().getMethod("getModId").invoke(mod))));
        }
        List<String> repair = new ArrayList<>();
        Object[] items = (Object[])itemRegistry.get(null);
        for (int id = 0; id < items.length; id++) {
            Object item = items[id];
            if (item != null && Boolean.TRUE.equals(itemRepairable.invoke(item))) {
                repair.add(quote(String.valueOf(id)) + ":" + itemMaxDamage.invoke(item));
            }
        }
        try (PrintWriter file = new PrintWriter(Files.newBufferedWriter(Paths.get(output), StandardCharsets.UTF_8))) {
            file.println("{\"mods\":" + array(mods) + ",\"repairDamage\":{" + String.join(",", repair) +
                "},\"crafting\":[");
            for (int i = 0; i < recipes.size(); i++) {
                Object recipe = recipes.get(i);
                String encoded;
                try {
                    encoded = recipe(recipe);
                } catch (InvocationTargetException problem) {
                    encoded = "{\"class\":" + quote(recipe.getClass().getName()) + ",\"error\":" +
                        quote(String.valueOf(problem.getCause())) + "}";
                }
                file.println(encoded + (i + 1 == recipes.size() ? "" : ","));
            }
            file.println("]}");
            if (file.checkError()) throw new IOException("Unable to write the recipe registry");
        }
    }
}
