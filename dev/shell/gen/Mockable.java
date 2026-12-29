import jdk.internal.org.objectweb.asm.*;
import java.io.*;
import java.util.*;
import java.util.zip.*;

/** Rewrites android.jar so that every method quietly returns nothing, instead of throwing "Stub!". */
public class Mockable {
    public static void main(String[] a) throws Exception {
        try (ZipFile in = new ZipFile(a[0]); ZipOutputStream out = new ZipOutputStream(new FileOutputStream(a[1]))) {
            for (Enumeration<? extends ZipEntry> e = in.entries(); e.hasMoreElements();) {
                ZipEntry z = e.nextElement();
                if (!z.getName().endsWith(".class") || z.getName().startsWith("java/")) continue;
                ClassReader r = new ClassReader(in.getInputStream(z).readAllBytes());
                ClassWriter w = new ClassWriter(0);
                r.accept(new ClassVisitor(Opcodes.ASM8, w) {
                    @Override public void visit(int v, int acc, String n, String s, String sup, String[] i) { super.visit(v, acc & ~Opcodes.ACC_FINAL, n, s, sup, i); }
                    @Override public MethodVisitor visitMethod(int acc, String n, String d, String s, String[] ex) {
                        MethodVisitor m = super.visitMethod(acc & ~Opcodes.ACC_FINAL, n, d, s, ex);
                        if ((acc & (Opcodes.ACC_ABSTRACT | Opcodes.ACC_NATIVE)) != 0 || n.equals("<clinit>") || n.equals("<init>")) {
                            if (!n.equals("<init>")) return m;
                            // keep the call to super(), drop the throw that follows it
                            return new MethodVisitor(Opcodes.ASM8, m) {
                                boolean cut;
                                @Override public void visitTypeInsn(int op, String t) { if (op == Opcodes.NEW && t.equals("java/lang/RuntimeException")) { cut = true; super.visitInsn(Opcodes.RETURN); } else if (!cut) super.visitTypeInsn(op, t); }
                                @Override public void visitInsn(int op) { if (!cut) super.visitInsn(op); }
                                @Override public void visitLdcInsn(Object o) { if (!cut) super.visitLdcInsn(o); }
                                @Override public void visitMethodInsn(int op, String o, String nn, String dd, boolean itf) { if (!cut) super.visitMethodInsn(op, o, nn, dd, itf); }
                                @Override public void visitFrame(int t, int nl, Object[] l, int ns, Object[] st) { if (!cut) super.visitFrame(t, nl, l, ns, st); }
                            };
                        }
                        m.visitCode();
                        Type t = Type.getReturnType(d);
                        int op = t.getOpcode(Opcodes.IRETURN);
                        switch (t.getSort()) {
                            case Type.VOID: break;
                            case Type.LONG: m.visitInsn(Opcodes.LCONST_0); break;
                            case Type.FLOAT: m.visitInsn(Opcodes.FCONST_0); break;
                            case Type.DOUBLE: m.visitInsn(Opcodes.DCONST_0); break;
                            case Type.OBJECT: case Type.ARRAY: m.visitInsn(Opcodes.ACONST_NULL); break;
                            default: m.visitInsn(Opcodes.ICONST_0);
                        }
                        m.visitInsn(op);
                        int size = (Type.getArgumentsAndReturnSizes(d) >> 2) - ((acc & Opcodes.ACC_STATIC) != 0 ? 1 : 0);
                        m.visitMaxs(2, size);
                        m.visitEnd();
                        return null;
                    }
                }, ClassReader.SKIP_FRAMES);
                out.putNextEntry(new ZipEntry(z.getName()));
                out.write(w.toByteArray());
            }
        }
    }
}
