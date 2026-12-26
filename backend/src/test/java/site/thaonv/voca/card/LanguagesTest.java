package site.thaonv.voca.card;

import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LanguagesTest {

    @Test
    void everyLanguageHasAUniqueCodeSlugPrefixAndVoices() {
        Set<String> codes = new HashSet<>();
        Set<String> prefixes = new HashSet<>();
        for (Languages.Language l : Languages.all()) {
            assertTrue(codes.add(l.code()), "duplicate code " + l.code());
            assertTrue(prefixes.add(l.slugPrefix()), "duplicate slug prefix " + l.slugPrefix());
            assertFalse(l.nameVi().isBlank());
            assertFalse(l.nativeName().isBlank());
            assertTrue(l.voiceFemale().endsWith("Neural") && l.voiceMale().endsWith("Neural"));
        }
        assertEquals(18, codes.size());
    }

    @Test
    void resolvesLocaleStyleCodes() {
        assertEquals("en", Languages.find("EN-us").orElseThrow().code());
        assertEquals("zh-CN", Languages.find("zh").orElseThrow().code());
        assertEquals("zh-CN", Languages.find("zh_Hans").orElseThrow().code());
        assertEquals("ja", Languages.find("ja-JP").orElseThrow().code());
        assertEquals("pt", Languages.find("pt-BR").orElseThrow().code());
        assertTrue(Languages.find("xx").isEmpty());
        assertTrue(Languages.find(" ").isEmpty());
    }

    @Test
    void unknownStoredValuesFallBackToEnglish() {
        assertEquals("en", Languages.of(null).code());
        assertEquals("en", Languages.of("klingon").code());
        assertEquals("ko", Languages.of("ko").code());
    }

    @Test
    void canonicalCodesDropUnknownAndDuplicateEntries() {
        assertEquals(List.of("ja", "en", "zh-CN"), Languages.canonicalCodes(List.of("ja", "EN", "xx", "ja-JP", "zh")));
        assertEquals(List.of(), Languages.canonicalCodes(null));
    }
}
