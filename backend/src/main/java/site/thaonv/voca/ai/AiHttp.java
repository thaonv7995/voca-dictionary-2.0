package site.thaonv.voca.ai;

import io.netty.channel.ChannelOption;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.netty.http.client.HttpClient;
import reactor.netty.resources.ConnectionProvider;

import java.time.Duration;

/**
 * Shared HTTP plumbing for the LLM/TTS providers.
 *
 * <p>The default pool keeps idle connections forever, so after a quiet spell the next call was
 * sent down a socket the provider (or a proxy in between) had already dropped and failed with a
 * reset. Idle connections are now retired before that can happen, and an unreachable host fails
 * in seconds instead of hanging until the request deadline.
 */
final class AiHttp {

    private static final ConnectionProvider POOL = ConnectionProvider.builder("voca-ai")
            .maxConnections(200)
            .maxIdleTime(Duration.ofSeconds(30))
            .maxLifeTime(Duration.ofMinutes(10))
            .evictInBackground(Duration.ofSeconds(30))
            .build();

    private AiHttp() {
    }

    static WebClient client(int maxInMemoryBytes) {
        HttpClient http = HttpClient.create(POOL)
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, 10_000);
        return WebClient.builder()
                .clientConnector(new ReactorClientHttpConnector(http))
                .codecs(c -> c.defaultCodecs().maxInMemorySize(maxInMemoryBytes))
                .build();
    }
}
