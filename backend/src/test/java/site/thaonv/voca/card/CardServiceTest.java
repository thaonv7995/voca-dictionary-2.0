package site.thaonv.voca.card;

import org.junit.jupiter.api.Test;
import site.thaonv.voca.common.ApiException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CardServiceTest {

    @Test
    void createsStableUnicodeSlugForChineseCards() {
        assertEquals("学习", CardService.slugify("学习"));
        assertEquals("zh-学习", CardService.slugFor("zh-CN", "学习"));
    }

    @Test
    void preservesExistingEnglishSlugFormat() {
        assertEquals("follow-up", CardService.slugFor("en", "Follow up"));
        assertEquals("en", CardService.normalizeLanguage(null));
    }

    @Test
    void otherLanguagesGetACollisionFreeSlugPrefix() {
        assertEquals("ja_猫", CardService.slugFor("ja", "猫"));
        assertEquals("fr_pomme-de-terre", CardService.slugFor("fr-FR", "Pomme de terre"));
        // An English phrase can never produce the "de_" prefix, so "de facto" and German "Facto" differ.
        assertEquals("de-facto", CardService.slugFor("en", "de facto"));
        assertEquals("de_facto", CardService.slugFor("de", "Facto"));
    }

    @Test
    void suppliedSlugKeepsItsLanguagePrefix() {
        assertEquals("ja_猫", CardService.slugFromInput("ja", "ja_猫", "猫"));
        assertEquals("ja_neko", CardService.slugFromInput("ja", "Neko", "猫"));
        assertEquals("zh-学习", CardService.slugFromInput("zh-CN", "zh-学习", "学习"));
        assertEquals("follow-up", CardService.slugFromInput("en", "Follow_Up", "follow up"));
        assertEquals("ko_사과", CardService.slugFromInput("ko", null, "사과"));
    }

    @Test
    void creatingACardRejectsAnUnknownLanguageButDefaultsWhenMissing() {
        assertEquals("en", CardService.requireLanguage(null));
        assertEquals("en", CardService.requireLanguage("  "));
        assertEquals("ja", CardService.requireLanguage("ja-JP"));
        ApiException e = assertThrows(ApiException.class, () -> CardService.requireLanguage("klingon"));
        assertEquals("UNSUPPORTED_LANGUAGE", e.getCode());
    }
}
