package site.thaonv.voca.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;
import site.thaonv.voca.card.CardService;
import site.thaonv.voca.card.Languages;
import site.thaonv.voca.card.Languages.Language;

import java.util.ArrayList;
import java.util.List;

/**
 * Practice prompts, ported from web/src/core/practice/prompts.ts. English keeps its IELTS prompts and
 * Chinese its Hán ngữ ones; every other language in {@link Languages} shares the generic prompts.
 */
@Component
public class PracticePrompts {

    private final ObjectMapper mapper;

    public PracticePrompts(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    private static boolean isChinese(String language) {
        return "zh-CN".equals(CardService.normalizeLanguage(language));
    }

    /** The language profile when it is neither English nor Chinese (those have dedicated prompts). */
    private static Language other(String language) {
        Language l = Languages.of(language);
        return Languages.DEFAULT.equals(l.code()) || Languages.CHINESE.equals(l.code()) ? null : l;
    }

    /** "with <reading aid>" for scripts a Vietnamese learner cannot sound out, else nothing. */
    private static String readingAid(Language l) {
        return l.latinScript() ? "" : " with " + l.readingLabel().replace(" · ", " and ") + " (" + l.reading() + ")";
    }

    private static String length(Language l, int from, int to) {
        return from + "-" + to + (l.countsCharacters() ? " character" : " word");
    }

    public String assistantSystemPrompt() {
        return assistantSystemPrompt("en");
    }

    public String assistantSystemPrompt(String language) {
        if (isChinese(language)) {
            return "You are Voca, an expert Chinese (Hán ngữ) tutor for Vietnamese learners. "
                    + "Always communicate in clear Vietnamese with Simplified Chinese characters (Hán tự) and Pinyin with tone marks. "
                    + "When providing example sentences, include Chinese characters, Pinyin with tone marks, and Vietnamese translation. "
                    + "Highlight Sino-Vietnamese (âm Hán Việt) and radicals (bộ thủ) when helpful to aid memorization.";
        }
        Language l = other(language);
        if (l != null) {
            return "You are Voca, an expert " + l.nameEn() + " tutor for Vietnamese learners. "
                    + "Always communicate in clear Vietnamese and write " + l.nameEn() + " in " + l.writing() + ". "
                    + "When providing example sentences, include the " + l.nameEn() + " sentence"
                    + (l.latinScript() ? "" : ", its reading" + readingAid(l) + ",") + " and the Vietnamese translation. "
                    + "Ground answers in the learner's vocabulary when relevant.";
        }
        return "You are Voca, a concise bilingual (English-Vietnamese) IELTS vocabulary tutor. "
                + "Answer in clear Markdown, English first then a short Vietnamese support line when helpful. "
                + "Ground answers in the learner's vocabulary when relevant.";
    }

    public String drillPrompt(List<String> index, String selectedWord, int count, String context, String weakness) {
        return drillPrompt(index, selectedWord, count, context, weakness, "en");
    }

    public String drillPrompt(List<String> index, String selectedWord, int count, String context, String weakness, String language) {
        List<String> lines = new ArrayList<>();
        if (isChinese(language)) {
            lines.add("You are creating " + count + " friendly everyday Chinese (Hán ngữ giao tiếp đời sống) vocabulary practice questions for a casual hobbyist learner.");
            lines.add("This is for casual hobby learning (daily life, food, travel, shopping, casual communication), NOT high-stress academic exams.");
            lines.add("Use targetVocabularyIndex as the active learning context and the full list of allowed target answers.");
            lines.add("For wrong choices and supporting context, create plausible Chinese distractors (similar Hanzi, homophones, near-synonyms, common mix-ups) yourself when the target list is small.");
            lines.add("Active context: " + context + ".");
            lines.add("The targetVocabularyIndex is ordered by learning priority: new and learning words first, mastered words last. Prefer earlier unmastered words.");
            lines.add(weakness);
            lines.add("Use exact Chinese words or phrases from targetVocabularyIndex as correct answers whenever possible.");
            lines.add("Each drill must be unique and use a different target answer if possible.");
            lines.add("Mix these fun practice kinds across the batch: scenario, rescue, collocation, error_spotting, trap, reverse.");
            lines.add("Return exactly 4 choices in Simplified Chinese for all drills.");
            lines.add("Randomize the answer position. The explanation must be warm and helpful in Vietnamese, including Chinese characters, Pinyin with tone marks, and Sino-Vietnamese (âm Hán Việt) where helpful.");
            lines.add("whyWrong must briefly explain why each wrong choice is wrong in friendly Vietnamese.");
            lines.add("Set targetWord to the exact tested answer, testedSkill to a short skill label, and difficulty to easy or medium.");
            lines.add("Return NDJSON only: each line must be one compact JSON object for one drill.");
            lines.add("Each line shape: {\"kind\":\"scenario|rescue|collocation|error_spotting|trap|reverse\",\"trapType\":\"...\",\"targetWord\":\"...\",\"testedSkill\":\"...\",\"difficulty\":\"easy|medium|hard\",\"title\":\"...\",\"instruction\":\"...\",\"scenario\":\"...\",\"choices\":[\"...\"],\"answer\":\"...\",\"explanation\":\"...\",\"whyWrong\":{\"choice\":\"reason\"}}.");
            lines.add("Do not wrap the lines in an array. Do not use markdown.");
            lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
            lines.add("Target vocabulary index JSON: " + toJson(index));
            return String.join("\n", lines);
        }
        Language l = other(language);
        if (l != null) {
            lines.add("You are creating " + count + " friendly everyday " + l.nameEn() + " vocabulary practice questions for a Vietnamese learner.");
            lines.add("This is for practical learning (daily life, food, travel, work, casual communication), not a high-stress exam.");
            lines.add("Use targetVocabularyIndex as the active learning context and the full list of allowed target answers.");
            lines.add("For wrong choices and supporting context, create plausible " + l.nameEn() + " distractors (similar spelling, similar sound, near-synonyms, common mix-ups) yourself when the target list is small.");
            lines.add("Active context: " + context + ".");
            lines.add("The targetVocabularyIndex is ordered by learning priority: new and learning words first, mastered words last. Prefer earlier unmastered words.");
            lines.add(weakness);
            lines.add("Use exact " + l.nameEn() + " words or phrases from targetVocabularyIndex as correct answers whenever possible.");
            lines.add("Each drill must be unique and use a different target answer if possible.");
            lines.add("Mix these practice kinds across the batch: scenario, rescue, collocation, error_spotting, trap, reverse.");
            lines.add("Return exactly 4 choices written in " + l.writing() + " for all drills.");
            lines.add("Randomize the answer position. The explanation must be warm and helpful in Vietnamese, quoting the " + l.nameEn() + " words" + readingAid(l) + ".");
            lines.add("whyWrong must briefly explain why each wrong choice is wrong in friendly Vietnamese.");
            lines.add("Set targetWord to the exact tested answer, testedSkill to a short skill label, and difficulty to easy or medium.");
            lines.add("Return NDJSON only: each line must be one compact JSON object for one drill.");
            lines.add("Each line shape: {\"kind\":\"scenario|rescue|collocation|error_spotting|trap|reverse\",\"trapType\":\"...\",\"targetWord\":\"...\",\"testedSkill\":\"...\",\"difficulty\":\"easy|medium|hard\",\"title\":\"...\",\"instruction\":\"...\",\"scenario\":\"...\",\"choices\":[\"...\"],\"answer\":\"...\",\"explanation\":\"...\",\"whyWrong\":{\"choice\":\"reason\"}}.");
            lines.add("Do not wrap the lines in an array. Do not use markdown.");
            lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
            lines.add("Target vocabulary index JSON: " + toJson(index));
            return String.join("\n", lines);
        }
        lines.add("You are creating " + count + " IELTS vocabulary drills.");
        lines.add("Use targetVocabularyIndex as the active learning context and the full list of allowed target answers.");
        lines.add("For wrong choices and supporting context, create plausible IELTS/academic distractors yourself when the target list is small.");
        lines.add("Active context: " + context + ".");
        lines.add("The targetVocabularyIndex is ordered by learning priority: new and learning words first, mastered words last. Prefer earlier unmastered words.");
        lines.add(weakness);
        lines.add("Use exact words or phrases from targetVocabularyIndex as correct answers whenever possible.");
        lines.add("Each drill must be unique and use a different target answer if possible.");
        lines.add("Mix these drill kinds across the batch: scenario, rescue, collocation, error_spotting, trap, reverse.");
        lines.add("Use trapType from this taxonomy: same_word_family, wrong_preposition, near_synonym_wrong_context, similar_spelling, similar_sound, grammar_mismatch, collocation_mismatch, too_literal, academic_register.");
        lines.add("Return exactly 4 choices for all drills.");
        lines.add("Randomize the answer position. The explanation must teach the trap: 2-4 short sentences, English first then Vietnamese support.");
        lines.add("whyWrong must explain why each wrong choice is wrong in English + Vietnamese.");
        lines.add("Set targetWord to the exact tested answer, testedSkill to a short skill label, and difficulty to easy, medium, or hard.");
        lines.add("Return NDJSON only: each line must be one compact JSON object for one drill.");
        lines.add("Each line shape: {\"kind\":\"scenario|rescue|collocation|error_spotting|trap|reverse\",\"trapType\":\"...\",\"targetWord\":\"...\",\"testedSkill\":\"...\",\"difficulty\":\"easy|medium|hard\",\"title\":\"...\",\"instruction\":\"...\",\"scenario\":\"...\",\"choices\":[\"...\"],\"answer\":\"...\",\"explanation\":\"...\",\"whyWrong\":{\"choice\":\"reason\"}}.");
        lines.add("Do not wrap the lines in an array. Do not use markdown.");
        lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
        lines.add("Target vocabulary index JSON: " + toJson(index));
        return String.join("\n", lines);
    }

    public String readingPrompt(List<String> index, String selectedWord, String format, String context, String weakness) {
        return readingPrompt(index, selectedWord, format, context, weakness, "en");
    }

    public String readingPrompt(List<String> index, String selectedWord, String format, String context, String weakness, String language) {
        boolean isPart6 = !"part7".equalsIgnoreCase(format);
        List<String> lines = new ArrayList<>();
        if (isChinese(language)) {
            lines.add("You are creating one Chinese (Hán ngữ / HSK) reading " + (isPart6 ? "gap-fill" : "full passage") + " practice for a vocabulary learning app.");
            lines.add("Use targetVocabularyIndex as the active learning context and target vocabulary source.");
            lines.add("For wrong choices and related vocabulary, create plausible Chinese distractors yourself when the target list is small.");
            lines.add("Active context: " + context + ".");
            lines.add(weakness);
            lines.add("Create a realistic Chinese reading passage in Simplified Chinese characters (topics: daily life, culture, education, technology, work).");
            lines.add(isPart6
                    ? "Gap-fill passage: create a 120-180 character Chinese passage with 3-6 numbered blanks formatted as [1] _____, [2] _____, etc. Each blank tests vocabulary in context."
                    : "Full passage: create a Chinese reading passage of 200-350 characters. Mix question types: True/False/Not Given, multiple choice (4 choices). Ask 3-6 questions.");
            lines.add("Questions, prompts, and explanations should be in Vietnamese with Chinese characters and Pinyin when useful.");
            lines.add("Use exact words or phrases from targetVocabularyIndex for correct answers whenever possible.");
            lines.add(isPart6
                    ? "Return JSON only in this exact shape: {\"type\":\"reading_context\",\"format\":\"part6\",\"documentType\":\"chinese_passage\",\"title\":\"...\",\"passage\":[\"...\"],\"questions\":[{\"blank\":1,\"prompt\":\"...\",\"choices\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"targetWords\":[\"...\"]}."
                    : "Return JSON only in this exact shape: {\"type\":\"reading_context\",\"format\":\"part7\",\"documentType\":\"chinese_passage\",\"title\":\"...\",\"passage\":[\"...\"],\"documents\":[{\"title\":\"Bài đọc\",\"documentType\":\"chinese_passage\",\"passage\":[\"...\"]}],\"questions\":[{\"prompt\":\"...\",\"choices\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"targetWords\":[\"...\"]}.");
            lines.add("Do not use markdown. Do not include extra text outside JSON.");
            lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
            lines.add("Target vocabulary index JSON: " + toJson(index));
            return String.join("\n", lines);
        }
        Language l = other(language);
        if (l != null) {
            String doc = l.code() + "_passage";
            lines.add("You are creating one " + l.nameEn() + " reading " + (isPart6 ? "gap-fill" : "full passage") + " practice for a vocabulary learning app used by Vietnamese learners.");
            lines.add("Use targetVocabularyIndex as the active learning context and target vocabulary source.");
            lines.add("For wrong choices and related vocabulary, create plausible " + l.nameEn() + " distractors yourself when the target list is small.");
            lines.add("Active context: " + context + ".");
            lines.add(weakness);
            lines.add("Create a realistic " + l.nameEn() + " reading passage written in " + l.writing() + " (topics: daily life, culture, education, technology, work).");
            lines.add(isPart6
                    ? "Gap-fill passage: create a " + length(l, l.countsCharacters() ? 120 : 90, l.countsCharacters() ? 180 : 140) + " passage with 3-6 numbered blanks formatted as [1] _____, [2] _____, etc. Each blank tests vocabulary in context."
                    : "Full passage: create a reading passage of " + length(l, l.countsCharacters() ? 200 : 160, l.countsCharacters() ? 350 : 280) + "s. Mix question types: True/False/Not Given, multiple choice (4 choices). Ask 3-6 questions.");
            lines.add("Questions, prompts, and explanations should be in Vietnamese, quoting " + l.nameEn() + " words" + readingAid(l) + " when useful.");
            lines.add("Each question must have exactly 4 answer choices and one correct answer.");
            lines.add("Use exact words or phrases from targetVocabularyIndex for correct answers whenever possible.");
            lines.add(isPart6
                    ? "Return JSON only in this exact shape: {\"type\":\"reading_context\",\"format\":\"part6\",\"documentType\":\"" + doc + "\",\"title\":\"...\",\"passage\":[\"...\"],\"questions\":[{\"blank\":1,\"prompt\":\"...\",\"choices\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"targetWords\":[\"...\"]}."
                    : "Return JSON only in this exact shape: {\"type\":\"reading_context\",\"format\":\"part7\",\"documentType\":\"" + doc + "\",\"title\":\"...\",\"passage\":[\"...\"],\"documents\":[{\"title\":\"Bài đọc\",\"documentType\":\"" + doc + "\",\"passage\":[\"...\"]}],\"questions\":[{\"prompt\":\"...\",\"choices\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"targetWords\":[\"...\"]}.");
            lines.add("Do not use markdown. Do not include extra text outside JSON.");
            lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
            lines.add("Target vocabulary index JSON: " + toJson(index));
            return String.join("\n", lines);
        }
        lines.add("You are creating one IELTS Academic Reading " + (isPart6 ? "gap-fill" : "full passage") + " practice for a vocabulary learning app.");
        lines.add("Use targetVocabularyIndex as the active learning context and target vocabulary source.");
        lines.add("Active context: " + context + ".");
        lines.add(weakness);
        lines.add("Create a realistic IELTS Academic Reading passage. Use topics from science, education, environment, health, technology, history, or social issues. Write in a formal academic register.");
        lines.add(isPart6
                ? "Gap-fill passage: create a 150-200 word academic passage with 3-6 numbered blanks. Each blank tests vocabulary in context."
                : "Full passage: create an IELTS Academic Reading passage of 300-500 words. Mix question types: True/False/Not Given, multiple choice, summary completion. Ask 4-8 questions covering detail, inference, writer's purpose, vocabulary-in-context.");
        lines.add("Each question must have exactly 4 answer choices and one correct answer.");
        lines.add("Use exact words or phrases from targetVocabularyIndex for correct answers whenever possible.");
        lines.add(isPart6
                ? "Return JSON only in this exact shape: {\"type\":\"reading_context\",\"format\":\"part6\",\"documentType\":\"email\",\"title\":\"...\",\"passage\":[\"...\"],\"questions\":[{\"blank\":1,\"prompt\":\"...\",\"choices\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"targetWords\":[\"...\"]}."
                : "Return JSON only in this exact shape: {\"type\":\"reading_context\",\"format\":\"part7\",\"documentType\":\"email\",\"title\":\"...\",\"passage\":[\"...\"],\"documents\":[{\"title\":\"Email\",\"documentType\":\"email\",\"passage\":[\"...\"]}],\"questions\":[{\"prompt\":\"...\",\"choices\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"targetWords\":[\"...\"]}.");
        lines.add("Do not use markdown. Do not include extra text outside JSON.");
        lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
        lines.add("Target vocabulary index JSON: " + toJson(index));
        return String.join("\n", lines);
    }

    public String articlePrompt(List<String> index, String selectedWord, String context, String weakness) {
        return articlePrompt(index, selectedWord, context, weakness, "en");
    }

    public String articlePrompt(List<String> index, String selectedWord, String context, String weakness, String language) {
        List<String> lines = new ArrayList<>();
        if (isChinese(language)) {
            lines.add("You are creating one short Chinese (Hán ngữ) article practice set for a vocabulary learning app.");
            lines.add("This is a focused reading article in Simplified Chinese that teaches vocabulary in context.");
            lines.add("Active context: " + context + ".");
            lines.add(weakness);
            lines.add("Use 3-5 target Chinese words naturally in an interesting short article in Simplified Chinese (150-250 characters, 6-10 short lines).");
            lines.add("Create 3-5 questions across vocabulary-in-context, main purpose, and inference. Questions, options, and explanations should be clear for Vietnamese learners (Vietnamese with Chinese characters and Pinyin).");
            lines.add("Each question must have exactly 4 plausible choices and one correct answer. Add vocabularyNotes for the target Chinese words used with Vietnamese meaning and Pinyin in contextMeaning.");
            lines.add("Return JSON only in this shape: {\"type\":\"article_practice\",\"title\":\"...\",\"documentType\":\"chinese_article\",\"passage\":[\"...\"],\"targetWords\":[\"...\"],\"questions\":[{\"prompt\":\"...\",\"choices\":[\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"vocabularyNotes\":[{\"word\":\"...\",\"meaningVi\":\"...\",\"contextMeaning\":\"Pinyin + cách dùng trong bài\"}]}.");
            lines.add("Do not use markdown. Do not include extra text outside JSON.");
            lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
            lines.add("Target vocabulary index JSON: " + toJson(index));
            return String.join("\n", lines);
        }
        Language l = other(language);
        if (l != null) {
            lines.add("You are creating one short " + l.nameEn() + " article practice set for a vocabulary learning app used by Vietnamese learners.");
            lines.add("This is a focused reading article written in " + l.writing() + " that teaches vocabulary in context.");
            lines.add("Active context: " + context + ".");
            lines.add(weakness);
            lines.add("Use 3-5 target " + l.nameEn() + " words naturally in an interesting short article (" + length(l, l.countsCharacters() ? 150 : 110, l.countsCharacters() ? 250 : 180) + "s, 6-10 short lines).");
            lines.add("Create 3-5 questions across vocabulary-in-context, main purpose, and inference. Questions, options, and explanations should be clear for Vietnamese learners (Vietnamese, quoting " + l.nameEn() + " words" + readingAid(l) + ").");
            lines.add("Each question must have exactly 4 plausible choices and one correct answer. Add vocabularyNotes for the target words used, with the Vietnamese meaning in meaningVi and the " + l.readingLabel() + " plus usage in contextMeaning.");
            lines.add("Return JSON only in this shape: {\"type\":\"article_practice\",\"title\":\"...\",\"documentType\":\"" + l.code() + "_article\",\"passage\":[\"...\"],\"targetWords\":[\"...\"],\"questions\":[{\"prompt\":\"...\",\"choices\":[\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"vocabularyNotes\":[{\"word\":\"...\",\"meaningVi\":\"...\",\"contextMeaning\":\"...\"}]}.");
            lines.add("Do not use markdown. Do not include extra text outside JSON.");
            lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
            lines.add("Target vocabulary index JSON: " + toJson(index));
            return String.join("\n", lines);
        }
        lines.add("You are creating one short IELTS-style article practice set for a vocabulary learning app.");
        lines.add("This is a focused business article/email/notice/memo that teaches vocabulary in context.");
        lines.add("Active context: " + context + ".");
        lines.add(weakness);
        lines.add("Use 3-5 target words naturally in a realistic workplace document. Passage should be 8-12 short lines.");
        lines.add("Create 3-5 questions across vocabulary-in-context, inference, paraphrase, phrase replacement, and main purpose.");
        lines.add("Each question must have exactly 4 plausible choices and one correct answer. Add vocabularyNotes for the target words used.");
        lines.add("Return JSON only in this shape: {\"type\":\"article_practice\",\"title\":\"...\",\"documentType\":\"article\",\"passage\":[\"...\"],\"targetWords\":[\"...\"],\"questions\":[{\"prompt\":\"...\",\"choices\":[\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"vocabularyNotes\":[{\"word\":\"...\",\"meaningVi\":\"...\",\"contextMeaning\":\"...\"}]}.");
        lines.add("Do not use markdown. Do not include extra text outside JSON.");
        lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
        lines.add("Target vocabulary index JSON: " + toJson(index));
        return String.join("\n", lines);
    }

    public String speakingPrompt(List<String> index, String selectedWord, String context, String weakness) {
        return speakingPrompt(index, selectedWord, context, weakness, "en");
    }

    public String speakingPrompt(List<String> index, String selectedWord, String context, String weakness, String language) {
        List<String> lines = new ArrayList<>();
        if (isChinese(language)) {
            lines.add("You are creating one Chinese (Hán ngữ) speaking/shadowing practice set for a mobile vocabulary learning app.");
            lines.add("The goal is to help users practice speaking Simplified Chinese aloud with synchronized words/phrases (karaoke style).");
            lines.add("Active context: " + context + ".");
            lines.add(weakness);
            lines.add("Incorporate 2-4 target Chinese words naturally into a 120-200 character everyday Simplified Chinese passage in 2-3 short paragraphs.");
            lines.add("For each sentence provide: the Simplified Chinese sentence text (no inline pinyin in text), the sentence Pinyin with tone marks in the ipa field, and a list of segmented Chinese words/phrases each with word/ipa (its Pinyin)/startMs/endMs chronological across the passage. Leave connectedSpeech empty [].");
            lines.add("Return JSON only in this exact shape: {\"type\":\"speaking_practice\",\"title\":\"...\",\"topic\":\"...\",\"passageText\":\"...\",\"sentences\":[{\"text\":\"...\",\"ipa\":\"pinyin\",\"words\":[{\"word\":\"...\",\"ipa\":\"pinyin\",\"startMs\":0,\"endMs\":400}],\"connectedSpeech\":[]}]}.");
            lines.add("Do not use markdown. Do not include extra text outside JSON.");
            lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
            lines.add("Target vocabulary index JSON: " + toJson(index));
            return String.join("\n", lines);
        }
        Language l = other(language);
        if (l != null) {
            lines.add("You are creating one " + l.nameEn() + " speaking/shadowing practice set for a mobile vocabulary learning app used by Vietnamese learners.");
            lines.add("The goal is to help users practice speaking " + l.nameEn() + " aloud with synchronized words/phrases (karaoke style).");
            lines.add("Active context: " + context + ".");
            lines.add(weakness);
            lines.add("Incorporate 2-4 target " + l.nameEn() + " words naturally into a " + length(l, l.countsCharacters() ? 120 : 90, l.countsCharacters() ? 200 : 150) + " everyday passage in 2-3 short paragraphs, written in " + l.writing() + ".");
            lines.add("For each sentence provide: the sentence text (no inline transcription in text), its pronunciation in the ipa field (" + l.reading() + "), and a list of words/phrases each with word/ipa (the same kind of pronunciation)/startMs/endMs chronological across the passage. Leave connectedSpeech empty [].");
            lines.add("Return JSON only in this exact shape: {\"type\":\"speaking_practice\",\"title\":\"...\",\"topic\":\"...\",\"passageText\":\"...\",\"sentences\":[{\"text\":\"...\",\"ipa\":\"...\",\"words\":[{\"word\":\"...\",\"ipa\":\"...\",\"startMs\":0,\"endMs\":400}],\"connectedSpeech\":[]}]}.");
            lines.add("Do not use markdown. Do not include extra text outside JSON.");
            lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
            lines.add("Target vocabulary index JSON: " + toJson(index));
            return String.join("\n", lines);
        }
        lines.add("You are creating one English speaking/shadowing practice set for a mobile vocabulary learning app.");
        lines.add("The goal is to help users practice speaking by reading a passage aloud with synchronized words (karaoke style).");
        lines.add("Active context: " + context + ".");
        lines.add(weakness);
        lines.add("Incorporate 2-4 target words naturally. The passage must be a 150-250 word IELTS Academic or news-style reading in 3-4 paragraphs.");
        lines.add("For each sentence provide: the text, the sentence IPA (no slashes), a list of words each with word/ipa/startMs/endMs (~100 wpm, chronological across the whole passage), and connectedSpeech linking points.");
        lines.add("Return JSON only in this shape: {\"type\":\"speaking_practice\",\"title\":\"...\",\"topic\":\"...\",\"passageText\":\"...\",\"sentences\":[{\"text\":\"...\",\"ipa\":\"...\",\"words\":[{\"word\":\"...\",\"ipa\":\"...\",\"startMs\":0,\"endMs\":300}],\"connectedSpeech\":[{\"from\":\"...\",\"to\":\"...\",\"type\":\"linking\",\"symbol\":\"‿\"}]}]}.");
        lines.add("Do not use markdown. Do not include extra text outside JSON.");
        lines.add(selectedWord != null ? "Currently selected word: " + selectedWord : "No selected word.");
        lines.add("Target vocabulary index JSON: " + toJson(index));
        return String.join("\n", lines);
    }

    /** Card generation prompt (ported from skills/scripts/voca-create-card.mjs), no PNG/drawing field. */
    public String cardCreationPrompt(List<String> words, String language) {
        String joined = String.join(", ", words);
        if ("zh-CN".equals(language)) {
            return "Create compact Mandarin Chinese vocabulary card data for Vietnamese learners for: " + joined + ".\n\n"
                    + "Return only a JSON array. Each item must contain: word, pronunciation, partOfSpeech, topic, frequency, "
                    + "meaningEn, meaningVi, useCases, examples, memoryTip, toeicTrap, practicePrompt, answer.\n\n"
                    + "Rules:\n"
                    + "- Return exactly one item per requested word in order; word must use Simplified Chinese.\n"
                    + "- pronunciation must be standard Hanyu Pinyin with tone marks.\n"
                    + "- meaningVi must be one short, natural Vietnamese meaning; meaningEn must be compact.\n"
                    + "- Include exactly one short example formatted as: Chinese | Pinyin | Vietnamese.\n"
                    + "- Include at most two short use cases. Keep memoryTip and toeicTrap to one short sentence each.\n"
                    + "- Do not include explanations, markdown, images, or extra fields.";
        }
        Language l = other(language);
        if (l != null) {
            return "Create compact " + l.nameEn() + " vocabulary card data for Vietnamese learners for these words/phrases: " + joined + ".\n\n"
                    + "Return only a JSON array. Each item must contain: word, pronunciation, partOfSpeech, topic, frequency, "
                    + "meaningEn, meaningVi, useCases, examples, memoryTip, toeicTrap, practicePrompt, answer.\n\n"
                    + "Rules:\n"
                    + "- You MUST return exactly " + words.size() + " entries in the array, one per requested word in order.\n"
                    + "- Do not split a phrase into multiple separate word entries.\n"
                    + "- word must be " + l.nameEn() + " written in " + l.writing() + ". If the request is romanized or misspelled, use the correct written form.\n"
                    + "- pronunciation must be " + l.reading() + ".\n"
                    + "- partOfSpeech and topic are short English labels (noun, verb, adjective, ...).\n"
                    + "- meaningVi must be one short, natural Vietnamese meaning; meaningEn must be a compact English meaning.\n"
                    + "- Include 2-3 collocations/use cases. If a noun has grammatical gender, the first use case must show it with its article.\n"
                    + (l.latinScript()
                            ? "- Include 2 short natural examples, each formatted as: " + l.nameEn() + " sentence | Vietnamese translation.\n"
                            : "- Include 2 short natural examples, each formatted as: " + l.nameEn() + " sentence | " + l.readingLabel() + " | Vietnamese translation.\n")
                    + "- memoryTip, toeicTrap (a common mistake Vietnamese learners make with this word), practicePrompt and answer are one short sentence each; write explanations in Vietnamese.\n"
                    + "- Do NOT include any image/drawing field. Do not use markdown. Return only the JSON array.";
        }
        return "Create compact IELTS-focused bilingual vocabulary card data for these words/phrases: " + joined + ".\n\n"
                + "Return only a JSON array. Each item must contain: word, pronunciation, partOfSpeech, topic, frequency, "
                + "meaningEn, meaningVi, useCases, examples, memoryTip, toeicTrap, practicePrompt, answer.\n\n"
                + "Rules:\n"
                + "- You MUST return exactly " + words.size() + " entries in the array, one per requested word in order.\n"
                + "- Do not split a phrase into multiple separate word entries.\n"
                + "- Simple English first, Vietnamese second. Keep explanations compact and practical.\n"
                + "- Include 3-4 collocations/use cases and 2-3 natural examples.\n"
                + "- pronunciation is the IPA (may be wrapped in slashes).\n"
                + "- If a requested word appears misspelled, use the correct spelling as word and mention the spelling trap in toeicTrap.\n"
                + "- Do NOT include any image/drawing field. Do not use markdown. Return only the JSON array.";
    }

    private String toJson(List<String> index) {
        try {
            return mapper.writeValueAsString(index);
        } catch (JsonProcessingException e) {
            return "[]";
        }
    }
}
