using Microsoft.Extensions.Logging;
using Sportner.Application.Abstractions.Location;
using Sportner.Application.Common.Results;

namespace Sportner.Infrastructure.Location;

/// <summary>
/// Google first, Nominatim when Google fails at runtime. Provider selection at
/// startup only checks that a key exists; it cannot see a key that is set but
/// rejected (expired trial, billing off, quota), which returned 403 for three
/// days and left address search fully down. This wrapper closes that gap for
/// search and reverse geocoding.
/// </summary>
internal sealed class ResilientPlaceProvider(
    GooglePlaceProvider primary,
    NominatimPlaceProvider fallback,
    ILogger<ResilientPlaceProvider> logger) : IPlaceProvider
{
    public async Task<Result<IReadOnlyList<PlaceSuggestion>>> SearchAsync(
        string query,
        string language,
        string? sessionToken,
        CancellationToken cancellationToken)
    {
        var result = await primary.SearchAsync(query, language, sessionToken, cancellationToken);
        if (result.IsSuccess)
        {
            return result;
        }

        LogFallback(nameof(SearchAsync), result.Errors);

        var fallbackResult = await fallback.SearchAsync(query, language, sessionToken, cancellationToken);
        return fallbackResult.IsSuccess ? fallbackResult : result;
    }

    // No fallback on purpose. A placeId is provider-specific: a Google place id
    // means nothing to Nominatim, so falling back would only turn the real
    // error into "not found". It is also unnecessary: Nominatim returns the
    // coordinates with the search results (see PlaceSuggestion.Latitude), so
    // after a search that fell back the client never calls details at all.
    public Task<Result<ResolvedPlace>> GetDetailsAsync(
        string placeId,
        string language,
        string? sessionToken,
        CancellationToken cancellationToken) =>
        primary.GetDetailsAsync(placeId, language, sessionToken, cancellationToken);

    public async Task<Result<ResolvedPlace>> ReverseGeocodeAsync(
        double latitude,
        double longitude,
        string language,
        CancellationToken cancellationToken)
    {
        var result = await primary.ReverseGeocodeAsync(latitude, longitude, language, cancellationToken);
        if (result.IsSuccess)
        {
            return result;
        }

        LogFallback(nameof(ReverseGeocodeAsync), result.Errors);

        var fallbackResult = await fallback.ReverseGeocodeAsync(latitude, longitude, language, cancellationToken);
        return fallbackResult.IsSuccess ? fallbackResult : result;
    }

    // Every request hits Google first and then falls back, so this warning is
    // the only signal that the primary provider is down.
    private void LogFallback(string operation, IReadOnlyList<Error> errors)
    {
        var first = errors.Count > 0 ? errors[0] : null;
        logger.LogWarning(
            "Google place provider failed in {Operation}, falling back to Nominatim. Error {ErrorCode}: {ErrorMessage}",
            operation,
            first?.Code,
            first?.Message);
    }
}
