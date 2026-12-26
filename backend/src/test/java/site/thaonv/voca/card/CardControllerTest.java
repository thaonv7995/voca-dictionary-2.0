package site.thaonv.voca.card;

import org.junit.jupiter.api.Test;
import site.thaonv.voca.ai.HtmlSheetService;
import site.thaonv.voca.user.UserPrincipal;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CardControllerTest {

    private final CardService cards = mock(CardService.class);
    private final CardController controller = new CardController(cards, mock(HtmlSheetService.class));
    private final UserPrincipal user = new UserPrincipal(7L, "a@voca.local", false);

    @Test
    void listWithoutVersionReturnsTheWholeListAsBefore() {
        when(cards.manifestVersion(7L)).thenReturn("v1");
        when(cards.listAll(7L)).thenReturn(List.of());

        Map<String, Object> res = controller.list(null, user);

        assertEquals("v1", res.get("version"));
        assertTrue(res.containsKey("cards"));
        assertFalse(res.containsKey("changed"));
    }

    @Test
    void listWithCurrentVersionSkipsTheList() {
        when(cards.manifestVersion(7L)).thenReturn("v1");

        Map<String, Object> res = controller.list("v1", user);

        assertEquals("v1", res.get("version"));
        assertEquals(false, res.get("changed"));
        assertFalse(res.containsKey("cards"));
        verify(cards, never()).listAll(7L);
    }

    @Test
    void listWithStaleVersionReturnsTheNewList() {
        when(cards.manifestVersion(7L)).thenReturn("v2");
        when(cards.listAll(7L)).thenReturn(List.of());

        Map<String, Object> res = controller.list("v1", user);

        assertEquals("v2", res.get("version"));
        assertEquals(true, res.get("changed"));
        assertTrue(res.containsKey("cards"));
    }
}
