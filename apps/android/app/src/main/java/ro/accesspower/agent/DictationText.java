package ro.accesspower.agent;

import java.text.Normalizer;
import java.util.Locale;

/** Ce s-a dictat, gata de scris: semnele spuse devin semne, iar spațiile și litera mare se potrivesc cu textul dinainte. */
final class DictationText {
    private DictationText() {}

    /** Perechi: cum se spune (fără diacritice) și ce se scrie. Cele lungi sunt primele. */
    private static final String[][] SIGNS = {
            {"semnul intrebarii", "?"}, {"semn de intrebare", "?"}, {"semnul exclamarii", "!"}, {"semn de exclamare", "!"},
            {"punct si virgula", ";"}, {"doua puncte", ":"}, {"puncte de suspensie", "…"}, {"paragraf nou", "\n\n"}, {"rand nou", "\n"}, {"linie noua", "\n"},
            {"virgula", ","}, {"punct", "."},
    };

    private static String fold(String s) {
        return Normalizer.normalize(s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
    }

    static String format(CharSequence before, String said) {
        String[] words = said == null ? new String[0] : said.trim().split("\\s+");
        StringBuilder out = new StringBuilder();
        String prev = before == null ? "" : before.toString();
        for (int i = 0; i < words.length; ) {
            if (words[i].isEmpty()) { i++; continue; }
            String sign = null;
            int used = 0;
            for (String[] s : SIGNS) {
                String[] w = s[0].split(" ");
                if (i + w.length > words.length) continue;
                boolean same = true;
                for (int k = 0; k < w.length && same; k++) same = fold(words[i + k]).equals(w[k]);
                if (same) { sign = s[1]; used = w.length; break; }
            }
            String all = prev + out;
            if (sign != null) {
                out.append(sign);
                i += used;
                continue;
            }
            String word = words[i++];
            char last = all.isEmpty() ? '\n' : all.charAt(all.length() - 1);
            String trimmed = all.replaceAll("[ \\t]+$", "");
            char end = trimmed.isEmpty() ? '\n' : trimmed.charAt(trimmed.length() - 1);
            if (".!?…\n".indexOf(end) >= 0) word = word.substring(0, 1).toUpperCase(new Locale("ro")) + word.substring(1);
            if (!Character.isWhitespace(last) && "(„\"'/@#-".indexOf(last) < 0) out.append(' ');
            out.append(word);
        }
        return out.toString();
    }

    /** Câte caractere ștergem ca să dispară ultimul cuvânt (cu spațiul lui). */
    static int lastWordLength(CharSequence before) {
        if (before == null) return 0;
        int i = before.length();
        while (i > 0 && Character.isWhitespace(before.charAt(i - 1))) i--;
        while (i > 0 && !Character.isWhitespace(before.charAt(i - 1))) i--;
        return Math.max(before.length() - i, before.length() > 0 ? 1 : 0);
    }
}
