import java.io.PrintStream;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.StringJoiner;

/** Exports the crafting data from the unmodified Mojang 1.4.7 client jar. */
public final class ExportVanillaWorkbench147 {
    private static Field field(Class<?> owner, String name) throws ReflectiveOperationException {
        Field field = owner.getDeclaredField(name);
        field.setAccessible(true);
        return field;
    }

    private static Method method(Class<?> owner, String name, Class<?>... parameters)
            throws ReflectiveOperationException {
        Method method = owner.getDeclaredMethod(name, parameters);
        method.setAccessible(true);
        return method;
    }

    private static String integers(int... values) {
        StringJoiner result = new StringJoiner(",", "[", "]");
        for (int value : values) result.add(Integer.toString(value));
        return result.toString();
    }

    private static final class StackReader {
        private final Field id;
        private final Field count;
        private final Method damage;
        private final Method tag;

        StackReader(Class<?> stack) throws ReflectiveOperationException {
            id = field(stack, "c");
            count = field(stack, "a");
            damage = method(stack, "j");
            tag = method(stack, "p");
        }

        String read(Object stack, boolean output) throws ReflectiveOperationException {
            if (stack == null) return "null";
            if (tag.invoke(stack) != null) {
                throw new IllegalStateException("A static recipe has a tagged stack: " + stack);
            }
            int meta = (Integer) damage.invoke(stack);
            return output ? integers(id.getInt(stack), meta, count.getInt(stack)) : integers(id.getInt(stack), meta);
        }
    }

    public static void main(String[] args) throws ReflectiveOperationException {
        PrintStream output = System.out;
        System.setOut(System.err); // CraftingManager reports the recipe count on initialization.
        Class.forName("amq"); // Bootstrap the block and item registries before CraftingManager.
        Class<?> manager = Class.forName("wn");
        Object singleton = method(manager, "a").invoke(null);
        List<?> recipes = (List<?>) method(manager, "b").invoke(singleton);
        Class<?> shaped = Class.forName("wq"), shapeless = Class.forName("wr");
        Field width = field(shaped, "b"), height = field(shaped, "c"), copyNbt = field(shaped, "f");
        Field shapedInputs = field(shaped, "d"), shapedOutput = field(shaped, "e");
        Field shapelessInputs = field(shapeless, "b"), shapelessOutput = field(shapeless, "a");
        StackReader stacks = new StackReader(Class.forName("ur"));
        List<String> rows = new ArrayList<>();
        List<String> dynamic = new ArrayList<>();
        for (Object recipe : recipes) {
            Class<?> type = recipe.getClass();
            Iterable<?> inputs;
            Object result;
            String dimensions = "", flags = "";
            if (type == shaped) {
                dimensions = "width:" + width.getInt(recipe) + ",height:" + height.getInt(recipe) + ",";
                if (copyNbt.getBoolean(recipe)) flags = ",copyNbt:true";
                inputs = Arrays.asList((Object[]) shapedInputs.get(recipe));
                result = shapedOutput.get(recipe);
            } else if (type == shapeless) {
                inputs = (List<?>) shapelessInputs.get(recipe);
                result = shapelessOutput.get(recipe);
            } else {
                dynamic.add(type.getName());
                continue;
            }
            StringJoiner ingredients = new StringJoiner(",", "[", "]");
            for (Object ingredient : inputs) ingredients.add(stacks.read(ingredient, false));
            rows.add("  {" + dimensions + "ingredients:" + ingredients + ",output:" + stacks.read(result, true) + flags + "},");
        }
        Collections.sort(dynamic);
        if (rows.size() != 206 || !dynamic.equals(Arrays.asList("we", "wh", "wk", "wl"))) {
            throw new IllegalStateException("Unexpected 1.4.7 recipe registry: " + rows.size() + " static, " + dynamic);
        }

        Class<?> item = Class.forName("up");
        Object[] registry = (Object[]) field(item, "e").get(null);
        Field itemId = field(item, "cj");
        Method damageable = method(item, "n"), maxDamage = method(item, "m");
        Method container = method(item, "r"), hasContainer = method(item, "s");
        StringJoiner repair = new StringJoiner(",", "{", "}");
        StringJoiner remainders = new StringJoiner(",", "{", "}");
        for (Object definition : registry) {
            if (definition == null) continue;
            int id = itemId.getInt(definition);
            if ((Boolean) damageable.invoke(definition)) repair.add(id + ":" + maxDamage.invoke(definition));
            if ((Boolean) hasContainer.invoke(definition)) {
                remainders.add(id + ":" + itemId.getInt(container.invoke(definition)));
            }
        }
        int[] dyeColors = (int[]) field(Class.forName("ty"), "b").get(null);
        float[][] woolPalette = (float[][]) field(Class.forName("pe"), "d").get(null);
        Method woolDamage = method(Class.forName("ajm"), "e_", int.class);
        StringJoiner woolColors = new StringJoiner(",", "[", "]");
        for (int dye = 0; dye < dyeColors.length; dye++) {
            float[] rgb = woolPalette[(Integer) woolDamage.invoke(null, dye)];
            woolColors.add(integers((int) (rgb[0] * 255f), (int) (rgb[1] * 255f), (int) (rgb[2] * 255f)));
        }

        output.println("// Generated by import/ExportVanillaWorkbench147.java from the Mojang 1.4.7 client jar.");
        output.println("// Reference jar SHA-1: 53ed4b9d5c358ecfff2d8b846b4427b888287028.");
        output.println("// Inputs are [id, damage] or null, damage -1 is a wildcard. Outputs include count.");
        output.println("export const vanillaWorkbenchData=[");
        for (String row : rows) output.println(row);
        output.println("];");
        output.println("export const vanillaWorkbenchRepairDamage=" + repair + ";");
        output.println("export const vanillaWorkbenchRemainders=" + remainders + ";");
        output.println("export const vanillaWorkbenchDyeColors=" + integers(dyeColors) + ";");
        output.println("export const vanillaWorkbenchWoolColors=" + woolColors + ";");
        System.err.println(rows.size() + " static recipes; dynamic families: " + dynamic);
    }
}
