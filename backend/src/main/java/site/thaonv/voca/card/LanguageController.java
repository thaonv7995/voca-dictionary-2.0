package site.thaonv.voca.card;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/** The languages cards can be created in. App path uses JWT; /v1 needs any valid API key. */
@RestController
public class LanguageController {

    @GetMapping({"/api/languages", "/v1/languages"})
    public Map<String, Object> languages() {
        List<Map<String, Object>> items = Languages.all().stream().map(Languages.Language::toDto).toList();
        return Map.of("default", Languages.DEFAULT, "languages", items);
    }
}
