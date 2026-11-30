using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Sportner.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMessagesConversationCreatedAtIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // CONCURRENTLY cannot run inside a transaction block, so every statement
            // is sent with suppressTransaction. The leading DROP clears an INVALID
            // leftover if an earlier concurrent build was interrupted.
            migrationBuilder.Sql(
                "DROP INDEX CONCURRENTLY IF EXISTS \"IX_Messages_ConversationId_CreatedAt_Id\";",
                suppressTransaction: true);

            migrationBuilder.Sql(
                "CREATE INDEX CONCURRENTLY \"IX_Messages_ConversationId_CreatedAt_Id\" ON \"Messages\" (\"ConversationId\", \"CreatedAt\", \"Id\");",
                suppressTransaction: true);

            migrationBuilder.Sql(
                "DROP INDEX CONCURRENTLY IF EXISTS \"IX_Messages_ConversationId\";",
                suppressTransaction: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                "DROP INDEX CONCURRENTLY IF EXISTS \"IX_Messages_ConversationId\";",
                suppressTransaction: true);

            migrationBuilder.Sql(
                "CREATE INDEX CONCURRENTLY \"IX_Messages_ConversationId\" ON \"Messages\" (\"ConversationId\");",
                suppressTransaction: true);

            migrationBuilder.Sql(
                "DROP INDEX CONCURRENTLY IF EXISTS \"IX_Messages_ConversationId_CreatedAt_Id\";",
                suppressTransaction: true);
        }
    }
}
