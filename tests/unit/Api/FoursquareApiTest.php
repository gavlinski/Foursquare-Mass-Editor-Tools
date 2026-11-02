<?php
declare(strict_types=1);

namespace ElioTools\Tests\Api;

use ElioTools\Api\FoursquareApi;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use PHPUnit\Framework\TestCase;
use RuntimeException;

final class FoursquareApiTest extends TestCase
{
    private array $history = [];

    public function testBuildsAuthenticationUrlWithOAuthParameters(): void
    {
        $api = new FoursquareApi('client-id', 'client-secret');
        $url = $api->getAuthenticationUrl('https://example.test/callback');
        parse_str((string) parse_url($url, PHP_URL_QUERY), $query);

        self::assertSame('https://foursquare.com/oauth2/authenticate', strtok($url, '?'));
        self::assertSame([
            'client_id' => 'client-id',
            'response_type' => 'code',
            'redirect_uri' => 'https://example.test/callback',
        ], $query);
    }

    public function testRequiresAnAccessTokenBeforePrivateRequests(): void
    {
        $api = new FoursquareApi('client-id', 'client-secret', $this->client([]));

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('No access token set');
        $api->getPrivate('venues/search');
    }

    public function testSendsAuthenticatedV2GetRequestAndDecodesResponse(): void
    {
        $api = new FoursquareApi(
            'client-id',
            'client-secret',
            $this->client([new Response(200, [], '{"response":{"venues":[]}}')])
        );
        $api->setAccessToken('test-token');

        self::assertSame(['response' => ['venues' => []]], $api->getPrivate('venues/search', ['near' => 'Brasilia']));
        self::assertCount(1, $this->history);
        self::assertSame('GET', $this->history[0]['request']->getMethod());
        self::assertSame('/v2/venues/search', $this->history[0]['request']->getUri()->getPath());

        parse_str($this->history[0]['request']->getUri()->getQuery(), $query);
        self::assertSame('test-token', $query['oauth_token']);
        self::assertSame('Brasilia', $query['near']);
        self::assertSame(date('Ymd'), $query['v']);
    }

    public function testExchangesOAuthCodeAndReturnsAccessToken(): void
    {
        $api = new FoursquareApi(
            'client-id',
            'client-secret',
            $this->client([new Response(200, [], '{"access_token":"issued-token"}')])
        );

        self::assertSame('issued-token', $api->getToken('auth-code', 'https://example.test/callback'));
        self::assertSame('POST', $this->history[0]['request']->getMethod());
        self::assertSame('/oauth2/access_token', $this->history[0]['request']->getUri()->getPath());

        parse_str((string) $this->history[0]['request']->getBody(), $form);
        self::assertSame('client-id', $form['client_id']);
        self::assertSame('client-secret', $form['client_secret']);
        self::assertSame('authorization_code', $form['grant_type']);
        self::assertSame('https://example.test/callback', $form['redirect_uri']);
        self::assertSame('auth-code', $form['code']);
    }

    public function testWrapsFailedV2RequestsAsRuntimeExceptions(): void
    {
        $api = new FoursquareApi(
            'client-id',
            'client-secret',
            $this->client([new Response(500, [], 'upstream failure')])
        );
        $api->setAccessToken('test-token');

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('API request failed:');
        $api->getPrivate('venues/search');
    }

    public function testWrapsFailedOAuthExchangesAsRuntimeExceptions(): void
    {
        $api = new FoursquareApi(
            'client-id',
            'client-secret',
            $this->client([new Response(400, [], 'invalid authorization code')])
        );

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Failed to get access token:');
        $api->getToken('invalid-code', 'https://example.test/callback');
    }

    private function client(array $responses): Client
    {
        $this->history = [];
        $stack = HandlerStack::create(new MockHandler($responses));
        $stack->push(Middleware::history($this->history));

        return new Client([
            'base_uri' => 'https://api.foursquare.com/',
            'handler' => $stack,
        ]);
    }
}
