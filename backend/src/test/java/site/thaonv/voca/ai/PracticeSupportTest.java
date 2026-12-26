package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import site.thaonv.voca.card.Card;
import site.thaonv.voca.card.CardRepository;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PracticeSupportTest {

    private final PracticePrompts prompts = new PracticePrompts(new ObjectMapper());

    @Test
    void buildsChinesePromptsWhenLanguageIsZhCn() {
        List<String> index = List.of("朋友", "咖啡");

        String assistant = prompts.assistantSystemPrompt("zh-CN");
        assertTrue(assistant.contains("Hán ngữ"));
        assertTrue(assistant.contains("Pinyin"));

        String drill = prompts.drillPrompt(index, "朋友", 3, "HSK 1", "none", "zh-CN");
        assertTrue(drill.contains("Chinese (Hán ngữ"));
        assertTrue(drill.contains("Simplified Chinese"));
        assertFalse(drill.contains("IELTS vocabulary drills"));

        String reading = prompts.readingPrompt(index, "朋友", "part6", "HSK 1", "none", "zh-CN");
        assertTrue(reading.contains("chinese_passage"));
        assertFalse(reading.contains("IELTS Academic Reading"));

        String article = prompts.articlePrompt(index, "朋友", "HSK 1", "none", "zh-CN");
        assertTrue(article.contains("chinese_article"));
        assertFalse(article.contains("IELTS-style article"));

        String speaking = prompts.speakingPrompt(index, "朋友", "HSK 1", "none", "zh-CN");
        assertTrue(speaking.contains("Chinese (Hán ngữ)"));
        assertFalse(speaking.contains("English speaking/shadowing"));
    }

    @Test
    void otherLanguagesGetPromptsInTheirOwnLanguageWithVietnameseExplanations() {
        List<String> index = List.of("猫", "食べる");

        String assistant = prompts.assistantSystemPrompt("ja");
        assertTrue(assistant.contains("Japanese tutor for Vietnamese learners"));
        assertTrue(assistant.contains("Romaji"));

        String card = prompts.cardCreationPrompt(List.of("猫"), "ja");
        assertTrue(card.contains("Japanese vocabulary card data"));
        assertTrue(card.contains("Hepburn romaji"));
        assertTrue(card.contains("Japanese sentence | Kana · Romaji | Vietnamese translation"));
        assertFalse(card.contains("IELTS"));

        String french = prompts.cardCreationPrompt(List.of("pomme"), "fr");
        assertTrue(french.contains("French sentence | Vietnamese translation"));
        assertTrue(french.contains("IPA"));
        assertFalse(french.contains("Pinyin"));

        String drill = prompts.drillPrompt(index, "猫", 3, "All", "none", "ja");
        assertTrue(drill.contains("everyday Japanese vocabulary practice"));
        assertFalse(drill.contains("IELTS"));
        assertFalse(drill.contains("Hán ngữ"));

        String reading = prompts.readingPrompt(List.of("Haus"), null, "part7", "All", "none", "de");
        assertTrue(reading.contains("German reading full passage"));
        assertTrue(reading.contains("de_passage"));
        assertTrue(reading.contains("160-280 words"));

        String article = prompts.articlePrompt(index, null, "All", "none", "ko");
        assertTrue(article.contains("ko_article"));
        assertTrue(article.contains("150-250 characters"));

        String speaking = prompts.speakingPrompt(List.of("casa"), null, "All", "none", "es");
        assertTrue(speaking.contains("Spanish speaking/shadowing"));
        assertFalse(speaking.contains("IELTS"));
    }

    @Test
    void preservesEnglishPromptsByDefault() {
        assertTrue(prompts.assistantSystemPrompt(null).contains("IELTS vocabulary tutor"));
        assertTrue(prompts.drillPrompt(List.of("mitigate"), null, 5, "All", "none", "en")
                .contains("IELTS vocabulary drills"));
    }

    @Test
    void vocabularyIndexScopesByOwnerAndLanguageSortedByPriority() {
        CardRepository repo = Mockito.mock(CardRepository.class);
        LlmClient llm = Mockito.mock(LlmClient.class);
        AiConfigResolver resolver = Mockito.mock(AiConfigResolver.class);

        Card mastered = card("谢谢", "mastered", 10);
        Card learning = card("朋友", "learning", 20);
        Card fresh = card("你好", "new", 30);
        when(repo.findByOwnerIdAndLanguage(42L, "zh-CN")).thenReturn(List.of(mastered, learning, fresh));

        PracticeService service = new PracticeService(repo, llm, resolver);
        List<String> result = service.vocabularyIndex(42L, "zh", 10);

        verify(repo).findByOwnerIdAndLanguage(42L, "zh-CN");
        assertEquals(List.of("你好", "朋友", "谢谢"), result);
    }

    @Test
    void vocabularyIndexNeverReadsAllUsersWhenOwnerIsNull() {
        CardRepository repo = Mockito.mock(CardRepository.class);
        LlmClient llm = Mockito.mock(LlmClient.class);
        AiConfigResolver resolver = Mockito.mock(AiConfigResolver.class);

        PracticeService service = new PracticeService(repo, llm, resolver);
        assertEquals(List.of(), service.vocabularyIndex(null, "en", 10));
        verify(repo, never()).findAll();
    }

    @Test
    void ttsAudioPathPreservesDistinctChineseSlugs(@ org.junit.jupiter.api.io.TempDir Path tempDir) {
        AiConfigResolver resolver = Mockito.mock(AiConfigResolver.class);
        TtsService tts = new TtsService(resolver, tempDir.toString());

        Path p1 = tts.pathFor("zh-学习");
        Path p2 = tts.pathFor("zh-你好");
        assertNotEquals(p1, p2);
        assertTrue(p1.getFileName().toString().contains("学习"));
        assertTrue(p2.getFileName().toString().contains("你好"));
    }

    private static Card card(String word, String level, long epochSeconds) {
        Card c = new Card();
        c.setWord(word);
        c.setLevel(level);
        c.setLanguage("zh-CN");
        c.setCreatedAt(Instant.ofEpochSecond(epochSeconds));
        return c;
    }
}
