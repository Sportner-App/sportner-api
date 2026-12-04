using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Sportner.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Duyuru bildirim türü ikiye ayrıldı: <c>Campaign</c> (50, eski Announcement; tanıtım,
    /// varsayılan kapalı) ve <c>ServiceAnnouncement</c> (51; bakım, kesinti, kural değişikliği,
    /// varsayılan açık). Model değişmedi, yalnızca veri taşınıyor.
    ///
    /// Varsayılanı değiştirmek tek başına yetmiyor: duyuru alıcı sorgusu tercih satırı olmayan
    /// kullanıcıyı "izin yok" sayar ve mevcut kullanıcıların tür 51 için satırı yok. Bu yüzden
    /// satırı olmayan her kullanıcıya uygulama içi + push açık, e-posta kapalı bir satır ekleniyor.
    /// Zaten satırı olan kullanıcıya dokunulmaz. Yeni kayıtlar satırı varsayılanlarla kendisi
    /// oluşturur. Tür 50 satırları olduğu gibi kalır (kullanıcının kampanya tercihi korunur).
    /// </summary>
    public partial class SplitAnnouncementNotificationType : Migration
    {
        /// <summary>NotificationType.ServiceAnnouncement</summary>
        private const short ServiceAnnouncement = 51;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                $"""
                INSERT INTO "NotificationSettings"
                    ("Id", "UserId", "NotificationType", "InAppEnabled", "PushEnabled", "EmailEnabled", "CreatedAt")
                SELECT gen_random_uuid(), u."Id", {ServiceAnnouncement}, true, true, false, now()
                FROM "Users" u
                WHERE NOT EXISTS (
                    SELECT 1 FROM "NotificationSettings" s
                    WHERE s."UserId" = u."Id"
                      AND s."NotificationType" = {ServiceAnnouncement}
                );
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                $"""
                DELETE FROM "NotificationSettings"
                WHERE "NotificationType" = {ServiceAnnouncement};
                """);
        }
    }
}
