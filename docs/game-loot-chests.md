# Game loot chest rewards

The regular QUEST creation and editing form includes **Story Reward Selections** and an opt-in **Generate Loot Chest Code for players when complete.** checkbox. The setting is copied when duplicating a quest. Grimoire event proposals use a separate submission workflow and do not show this checkbox.

A completed DM-managed game must be accepted in the owning player's character log before it issues a code. Unchecked games issue no new code. Existing codes are retained, and ordinary DM edits preserve accepted participant logs and their rewards. New codes save the adventure tier when issued; legacy codes are backfilled from their associated adventure during migration.

Each redemption draws one uniformly random eligible Magic Item Card definition from the existing catalog. Maximum rarities are Tier 1: Uncommon, Tier 2: Rare, Tier 3: Very Rare, and Tier 4: Legendary. Lower rarities are eligible. Unknown rarities, Artifacts, cards without front/back artwork, and exhausted limited editions are excluded. Card counts and limited-edition numbering use the existing catalog counters.

Redemption atomically claims the code, reserves the catalog edition, and creates the character's card. Repeated or concurrent requests cannot award another card. If no eligible card is available, the transaction rolls back and the code stays unused. The character page and Loot Chest page show the code's saved tier and maximum rarity. The Loot Chest page reveals the awarded card using the existing card viewer. This change does not add random gold or rerolls.

Before deploying, back up the production database, regenerate Prisma, and run `npm run db:migrate:game-loot-chests` against the production `DATABASE_URL`. The idempotent migration adds `Game.generateLootChestCodes` and `GameParticipant.chestTier`. Existing games keep their previous automatic-code behavior; newly created DM quests use the explicit checkbox. No existing code is regenerated or redeemed by the migration.

Questing Nights have the same checkbox in the admin session editor, with a read-only indicator on the public quest detail page. Enabling it requires a DM and adventure tier before marking the session completed. Seated players receive a completion notification linking to the public details, where they choose an owned character and accept the completed quest. Acceptance creates or reuses one linked Game, adds the accepted character log with 10 Downtime Days, and issues one code per player. Waitlisted and non-attending players cannot claim rewards. Repeat acceptance returns the original character log rather than issuing another code. The linked game and night keep the checkbox, completion status, and tier synchronized when edited.

For these night rewards also run `npm run db:migrate:questing-nights` before starting the new release. It adds the night checkbox and the unique `Game.questingNightSessionId` link. Existing nights default to unchecked. Validate the complete night flow with `npx tsx --test tests/questing-night-rewards.test.ts`.

Validation: `npx tsx --test tests/game-loot-chests.test.ts` covers migration idempotence, legacy backfill, ownership, completion and acceptance requirements, disabled chests, unique issuance, tier snapshots, repeated and concurrent redemption, edition limits, empty-pool rollback, and retained rewards after DM edits.
