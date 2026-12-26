package site.thaonv.voca.common;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

import java.io.IOException;

/**
 * Logs API requests that take longer than {@code app.slow-request-ms}, so "the API is slow" can be
 * answered from the server log: which route, how long, and — next to the LLM/TTS timing lines —
 * whether the time went to a provider or to Voca itself. Logs the route pattern, never the path
 * values or query string (they contain the user's words).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RequestTimingFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(RequestTimingFilter.class);

    private final long slowMs;

    public RequestTimingFilter(@Value("${app.slow-request-ms:1000}") long slowMs) {
        this.slowMs = slowMs;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return slowMs <= 0 || !(path.startsWith("/v1/") || path.startsWith("/api/"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long started = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            long ms = (System.nanoTime() - started) / 1_000_000;
            if (ms >= slowMs) {
                Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
                log.info("Slow request method={} route={} status={} elapsedMs={}",
                        request.getMethod(), pattern != null ? pattern : "(unmatched)", response.getStatus(), ms);
            }
        }
    }
}
