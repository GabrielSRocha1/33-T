DROP INDEX "crypto_user_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "crypto_user_symbol_uq" ON "crypto_holdings" USING btree ("user_id","symbol");