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
 * Chinese its Hán ngữ ones; every other language in {@link Languages} shares one template that is
 * filled from the language's own profile (register, card rules, memory aid, learner pitfalls).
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

    private static final String DRILL_SHAPE = "Each line shape: {\"kind\":\"scenario|rescue|collocation|error_spotting|trap|reverse\",\"trapType\":\"...\",\"targetWord\":\"...\",\"testedSkill\":\"...\",\"difficulty\":\"easy|medium|hard\",\"title\":\"...\",\"instruction\":\"...\",\"scenario\":\"...\",\"choices\":[\"...\"],\"answer\":\"...\",\"explanation\":\"...\",\"whyWrong\":{\"choice\":\"reason\"}}.";

    private static final String CARD_FIELDS = "Return only a JSON array. Each item must contain: word, pronunciation, partOfSpeech, topic, frequency, "
            + "meaningEn, meaningVi, useCases, examples, memoryTip, toeicTrap, practicePrompt, answer.\n\n";

    /** Shared by every reading prompt: a True/False/Not Given question has three choices, not four. */
    private static String choiceRule(String choiceLanguage, boolean vietnameseLabels) {
        return "Multiple choice questions have exactly 4 answer choices" + choiceLanguage + " and one correct answer. "
                + "True/False/Not Given questions use exactly the choices [\"True\", \"False\", \"Not Given\"]"
                + (vietnameseLabels ? " or [\"Đúng\", \"Sai\", \"Không đề cập\"]" : "") + ".";
    }

    public String assistantSystemPrompt() {
        return assistantSystemPrompt("en");
    }

    public String assistantSystemPrompt(String language) {
        if (isChinese(language)) {
            return "You are Voca, an expert Chinese (Hán ngữ) tutor for Vietnamese learners. "
                    + "Always communicate in clear Vietnamese with Simplified Chinese characters (Hán tự) and Pinyin with tone marks. "
                    + "When providing example sentences, include Chinese characters, Pinyin with tone marks, and Vietnamese translation. "
                    + "Highlight Sino-Vietnamese (âm Hán Việt) and radicals (bộ thủ) when helpful to aid memorization. "
                    + "Watch for the areas where Vietnamese learners usually go wrong: " + Languages.of(language).pitfalls() + ".";
        }
        Language l = other(language);
        if (l != null) {
            return "You are Voca, an expert " + l.nameEn() + " tutor for Vietnamese learners. "
                    + "Always communicate in clear Vietnamese and write " + l.nameEn() + " in " + l.writing() + ". "
                    + "When providing example sentences, include the " + l.nameEn() + " sentence"
                    + (l.latinScript() ? "" : ", its reading" + readingAid(l) + ",") + " and the Vietnamese translation. "
                    + "Use " + l.style() + ". "
                    + "As a memory aid prefer " + l.memory() + ". "
                    + "Watch for the areas where Vietnamese learners of " + l.nameEn() + " usually go wrong: " + l.pitfalls() + ". "
                    + "Ground answers in the learner's vocabulary when relevant.";
        }
        return "You are Voca, a concise bilingual (English-Vietnamese) IELTS vocabulary tutor. "
                + "Answer in clear Markdown, English first then a short Vietnamese support line when helpful. "
                + "Watch for the areas where Vietnamese learners usually go wrong: " + Languages.of(language).pitfalls() + ". "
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
            lines.add("scenario: a practical daily life / travel / food / casual chat situation in Simplified Chinese, asking which word fits.");
            lines.add("rescue: a friendly conversation line that sounds awkward or slightly incorrect, asking the learner to pick the natural word/phrase.");
            lines.add("collocation: pick the word that completes a natural everyday compound or collocation (e.g. 喝茶, 看电影).");
            lines.add("error_spotting: show a short everyday Chinese sentence with one wrong word/character. The 4 choices are words from the sentence, and the answer is the wrong one.");
            lines.add("trap: test a common confusion such as homophones, a wrong measure word (lượng từ), look-alike characters, or a Pinyin tone mix-up.");
            lines.add("reverse: give a clear Vietnamese meaning or Sino-Vietnamese (âm Hán Việt) hint and ask the learner to pick the matching Chinese word.");
            lines.add("Return exactly 4 choices in Simplified Chinese for all drills. One choice must be the answer; the others must be realistic distractors based on character, sound, Pinyin, or meaning.");
            lines.add("Randomize the answer position. The explanation must be warm and helpful in Vietnamese, including Chinese characters, Pinyin with tone marks, and Sino-Vietnamese (âm Hán Việt) where helpful.");
            lines.add("whyWrong must briefly explain why each wrong choice is wrong in friendly Vietnamese.");
            lines.add("Set targetWord to the exact tested answer, testedSkill to a short skill label, and difficulty to easy or medium.");
            lines.add("Prefer the currently selected word as answer if it can make a good question. Otherwise choose any good target from targetVocabularyIndex.");
            lines.add("Return NDJSON only: each line must be one compact JSON object for one drill.");
            lines.add(DRILL_SHAPE);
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
            lines.add("scenario: a practical daily life / travel / work situation written in " + l.nameEn() + ", asking which word fits.");
            lines.add("rescue: a sentence that sounds awkward or slightly incorrect, asking the learner to pick the natural word/phrase.");
            lines.add("collocation: pick the word that naturally completes a common collocation or fixed phrase.");
            lines.add("error_spotting: show a short " + l.nameEn() + " sentence with one wrong word. The 4 choices are words from the sentence, and the answer is the wrong one.");
            lines.add("trap: test a confusion Vietnamese learners of " + l.nameEn() + " really make, such as: " + l.pitfalls() + ".");
            lines.add("reverse: give a clear Vietnamese meaning and ask the learner to pick the matching " + l.nameEn() + " word.");
            lines.add("Write " + l.nameEn() + " sentences in " + l.style() + ".");
            lines.add("Return exactly 4 choices written in " + l.writing() + " for all drills. One choice must be the answer; the others must be realistic distractors based on form, sound, or meaning.");
            lines.add("Randomize the answer position. The explanation must be warm and helpful in Vietnamese, quoting the " + l.nameEn() + " words" + readingAid(l) + ".");
            lines.add("whyWrong must briefly explain why each wrong choice is wrong in friendly Vietnamese.");
            lines.add("Set targetWord to the exact tested answer, testedSkill to a short skill label, and difficulty to easy or medium.");
            lines.add("Prefer the currently selected word as answer if it can make a good question. Otherwise choose any good target from targetVocabularyIndex.");
            lines.add("Return NDJSON only: each line must be one compact JSON object for one drill.");
            lines.add(DRILL_SHAPE);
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
        lines.add("scenario: create a short academic, scientific, or general training situation and ask which word fits.");
        lines.add("rescue: show one incorrect or awkward sentence using a confusing word/collocation, then ask the learner to choose the best correction.");
        lines.add("collocation: ask which word naturally completes an academic/IELTS collocation, such as conduct research, significant impact, draw a conclusion, pose a threat.");
        lines.add("error_spotting: show one sentence with exactly one wrong word or phrase. The 4 choices must be words/phrases from that sentence, and the answer must be the wrong one.");
        lines.add("trap: test an IELTS trap such as wrong preposition, word family, confusing spelling, false friend, academic register mismatch, or unnatural collocation.");
        lines.add("reverse: show a Vietnamese meaning or academic context and ask the learner to choose the matching English word or phrase from targetVocabularyIndex.");
        lines.add("Do not use a plain dictionary-definition prompt.");
        lines.add("Return exactly 4 choices for all drills. One choice must be the answer; the others must be realistic traps based on spelling, sound, meaning, or academic/IELTS context.");
        lines.add("Randomize the answer position. The explanation must teach the trap: 2-4 short sentences, English first then Vietnamese support.");
        lines.add("whyWrong must explain why each wrong choice is wrong in English + Vietnamese.");
        lines.add("Set targetWord to the exact tested answer, testedSkill to a short skill label, and difficulty to easy, medium, or hard.");
        lines.add("Prefer the currently selected word as answer if it can make a good drill. Otherwise choose any good target from targetVocabularyIndex.");
        lines.add("Return NDJSON only: each line must be one compact JSON object for one drill.");
        lines.add(DRILL_SHAPE);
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
            lines.add(choiceRule(" in Chinese", true));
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
            lines.add("Create a realistic " + l.nameEn() + " reading passage written in " + l.writing() + " (topics: daily life, culture, education, technology, work). Use " + l.style() + ".");
            lines.add(isPart6
                    ? "Gap-fill passage: create a " + length(l, l.countsCharacters() ? 120 : 90, l.countsCharacters() ? 180 : 140) + " passage with 3-6 numbered blanks formatted as [1] _____, [2] _____, etc. Each blank tests vocabulary in context."
                    : "Full passage: create a reading passage of " + length(l, l.countsCharacters() ? 200 : 160, l.countsCharacters() ? 350 : 280) + "s. Mix question types: True/False/Not Given, multiple choice (4 choices). Ask 3-6 questions.");
            lines.add("Questions, prompts, and explanations should be in Vietnamese, quoting " + l.nameEn() + " words" + readingAid(l) + " when useful.");
            lines.add(choiceRule(" in " + l.nameEn(), true));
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
        lines.add("For wrong choices and related vocabulary, create plausible academic/IELTS distractors yourself when the target list is small.");
        lines.add("Active context: " + context + ".");
        lines.add(weakness);
        lines.add("Create a realistic IELTS Academic Reading passage. Use topics from science, education, environment, health, technology, history, or social issues. Write in a formal academic register with specific but clear details.");
        lines.add(isPart6
                ? "Gap-fill passage: create a 150-200 word academic passage with 3-6 numbered blanks formatted exactly as [1] _____, [2] _____, etc., one question per blank. It should read like an excerpt from a journal article, textbook, or research summary. Choices must be close academic traps: same word family, collocation, grammar fit, meaning fit, or register."
                : "Full passage: create an IELTS Academic Reading passage of 300-500 words on a single topic in 3-5 paragraphs. Mix at least 2 question types: True/False/Not Given, multiple choice, summary completion. Ask 4-8 questions covering detail, inference, writer's purpose, vocabulary-in-context. Choices must be plausible and tied to the passage.");
        lines.add(choiceRule("", false));
        lines.add("Use exact words or phrases from targetVocabularyIndex for correct answers whenever possible.");
        lines.add(isPart6
                ? "Return JSON only in this exact shape: {\"type\":\"reading_context\",\"format\":\"part6\",\"documentType\":\"academic_passage\",\"title\":\"...\",\"passage\":[\"...\"],\"questions\":[{\"blank\":1,\"prompt\":\"...\",\"choices\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"targetWords\":[\"...\"]}."
                : "Return JSON only in this exact shape: {\"type\":\"reading_context\",\"format\":\"part7\",\"documentType\":\"academic_passage\",\"title\":\"...\",\"passage\":[\"...\"],\"documents\":[{\"title\":\"Passage\",\"documentType\":\"academic_passage\",\"passage\":[\"...\"]}],\"questions\":[{\"prompt\":\"...\",\"choices\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}],\"targetWords\":[\"...\"]}.");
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
            lines.add("This is a focused reading article written in " + l.writing() + " that teaches vocabulary in context. Use " + l.style() + ".");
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
        lines.add("This is a focused academic or general training article/report/essay excerpt that teaches vocabulary in context.");
        lines.add("Active context: " + context + ".");
        lines.add(weakness);
        lines.add("Use targetVocabularyIndex as the target vocabulary source. Prefer earlier unmastered words and recent mistake areas.");
        lines.add("Use 3-5 target words naturally in a realistic academic or informational document. Passage should be 8-12 short lines.");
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
            lines.add("Incorporate 2-4 target " + l.nameEn() + " words naturally into a " + length(l, l.countsCharacters() ? 120 : 90, l.countsCharacters() ? 200 : 150) + " everyday passage in 2-3 short paragraphs, written in " + l.writing() + ". Use " + l.style() + ".");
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

    /**
     * Card generation prompt (ported from skills/scripts/voca-create-card.mjs), no PNG/drawing field.
     * The stored field is still called {@code toeicTrap}; it holds the learner's most likely mistake.
     */
    public String cardCreationPrompt(List<String> words, String language) {
        String joined = String.join(", ", words);
        Language profile = Languages.of(language);
        String count = "- You MUST return exactly " + words.size() + (words.size() == 1 ? " entry" : " entries")
                + " in the array, one per requested word in order.\n"
                + "- Do not split a phrase into multiple separate word entries.\n";
        String senses = "the most common meaning in short, natural Vietnamese (add a second sense after \"; \" only when it is just as common)";
        if (isChinese(language)) {
            return "Create compact Mandarin Chinese vocabulary card data for Vietnamese learners for: " + joined + ".\n\n"
                    + CARD_FIELDS
                    + "Rules:\n"
                    + count
                    + "- word must use Simplified Chinese. If the request is Pinyin, Traditional or miswritten, use the correct Simplified form.\n"
                    + "- pronunciation must be standard Hanyu Pinyin with tone marks.\n"
                    + "- partOfSpeech and topic are short English labels (noun, verb, measure word, ...; Food, Travel, Work, ...).\n"
                    + "- frequency is the " + profile.level() + ".\n"
                    + "- meaningVi: " + senses + "; meaningEn must be compact.\n"
                    + "- Include at most two short use cases, each followed by its Vietnamese meaning in parentheses. For a noun, the first use case shows its measure word (一本书, 一个朋友).\n"
                    + "- Include exactly one short example formatted as: Chinese | Pinyin | Vietnamese.\n"
                    + "- memoryTip: one short Vietnamese sentence that starts with " + profile.memory() + ".\n"
                    + "- toeicTrap: one short Vietnamese sentence on the mistake Vietnamese learners most often make with this word (typical areas: " + profile.pitfalls() + ").\n"
                    + "- practicePrompt: one short Chinese sentence with the word replaced by ____ and its Vietnamese translation in parentheses; answer: the missing word.\n"
                    + "- Do not include explanations, markdown, images, or extra fields.";
        }
        Language l = other(language);
        if (l != null) {
            StringBuilder rules = new StringBuilder();
            for (String rule : l.cardRules()) {
                rules.append("- ").append(rule).append("\n");
            }
            return "Create compact " + l.nameEn() + " vocabulary card data for Vietnamese learners for these words/phrases: " + joined + ".\n\n"
                    + CARD_FIELDS
                    + "Rules:\n"
                    + count
                    + "- word must be " + l.nameEn() + " written in " + l.writing() + ". If the request is romanized or misspelled, use the correct written form. "
                    + "Keep an inflected form as requested and name its dictionary form in the first use case.\n"
                    + "- pronunciation must be " + l.reading() + ".\n"
                    + "- partOfSpeech and topic are short English labels (noun, verb, adjective, ...; Food, Travel, Work, ...).\n"
                    + "- frequency is the " + l.level() + ".\n"
                    + "- meaningVi: " + senses + "; meaningEn must be a compact English meaning.\n"
                    + "- useCases: 2-3 common collocations or patterns, each followed by its Vietnamese meaning in parentheses.\n"
                    + rules
                    + "- examples: 2 short natural sentences in " + l.style() + ", each formatted as: " + l.nameEn() + " sentence | "
                    + (l.latinScript() ? "" : l.readingLabel() + " | ") + "Vietnamese translation.\n"
                    + "- memoryTip: one short Vietnamese sentence built on " + l.memory() + ".\n"
                    + "- toeicTrap: one short Vietnamese sentence on the mistake Vietnamese learners most often make with this word (typical areas: " + l.pitfalls() + ").\n"
                    + "- practicePrompt: one short " + l.nameEn() + " sentence with the word replaced by ____ and its Vietnamese translation in parentheses; answer: the exact missing form.\n"
                    + "- Do NOT include any image/drawing field. Do not use markdown. Return only the JSON array.";
        }
        return "Create compact IELTS-focused bilingual vocabulary card data for these words/phrases: " + joined + ".\n\n"
                + CARD_FIELDS
                + "Rules:\n"
                + count
                + "- Simple English first, Vietnamese second. Keep explanations compact and practical.\n"
                + "- pronunciation is the IPA (may be wrapped in slashes).\n"
                + "- partOfSpeech is a short label (noun, verb, adjective, phrasal verb, ...); topic is a short IELTS topic label (Education, Environment, Health, Technology, Work, ...).\n"
                + "- frequency is the " + profile.level() + ".\n"
                + "- meaningEn: one short definition in simple English; meaningVi: " + senses + ".\n"
                + "- useCases: 3-4 collocations, each followed by its Vietnamese meaning in parentheses.\n"
                + "- examples: 2-3 natural sentences in academic or everyday IELTS contexts.\n"
                + "- memoryTip: one short tip built on " + profile.memory() + ".\n"
                + "- toeicTrap: one or two short sentences on the mistake Vietnamese learners most often make with this word (typical areas: " + profile.pitfalls() + "). "
                + "The field name is historical: write an IELTS/general usage trap and do not mention TOEIC.\n"
                + "- practicePrompt: one fill-in-the-blank sentence with four options (A)-(D) that test the trap; answer: the correct letter.\n"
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
