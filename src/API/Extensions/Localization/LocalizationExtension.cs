using System.Globalization;
using Microsoft.AspNetCore.Localization;
using Microsoft.Extensions.Options;

namespace Sportner.API.Extensions.Localization;

public static class LocalizationExtension
{
    /// <summary>
    /// Nötr kodlar (<c>en</c>, <c>tr</c>) bilerek listede: .NET'in üst kültüre
    /// düşmesi özelden genele çalışır (<c>en-GB</c> → <c>en</c>), tersi değil.
    /// Yalnızca <c>en-US</c> desteklenirken <c>Accept-Language: en</c> gönderen
    /// bir istemci hiçbir şeye eşleşmiyor ve sessizce varsayılan Türkçeye
    /// düşüyordu. Mobil uygulama tam kodu gönderiyor, bu yüzden onu etkilemiyordu.
    /// </summary>
    private static readonly List<CultureInfo> SupportedCultures =
    [
        new CultureInfo("en-US"),
        new CultureInfo("en"),
        new CultureInfo("tr-TR"),
        new CultureInfo("tr")
    ];

    private static readonly List<CultureInfo> SupportedDataCultures =
    [
        new CultureInfo("en-US")
    ];

    public static IServiceCollection AddCustomLocalization(this IServiceCollection services)
    {
        services.AddLocalization();

        services.Configure<RequestLocalizationOptions>(options =>
        {
            options.DefaultRequestCulture = new RequestCulture(culture: "en-US", uiCulture: "tr-TR");
            options.SupportedCultures = SupportedDataCultures;
            options.SupportedUICultures = SupportedCultures;
            options.RequestCultureProviders = [new AcceptLanguageHeaderRequestCultureProvider()];
        });

        return services;
    }

    public static IApplicationBuilder UseCustomLocalization(this IApplicationBuilder app)
    {
        var options = app.ApplicationServices
            .GetRequiredService<IOptions<RequestLocalizationOptions>>()
            ?.Value;

        if (options != null)
        {
            app.UseRequestLocalization(options);
        }

        return app;
    }
}
