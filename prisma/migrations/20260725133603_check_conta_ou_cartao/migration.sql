-- Uma transação pertence a uma conta OU a um cartão, nunca aos dois,
-- e nunca a nenhum dos dois.
ALTER TABLE "Transaction"
  ADD CONSTRAINT "transaction_conta_xor_cartao"
  CHECK (
    ("accountId" IS NOT NULL AND "creditCardId" IS NULL)
    OR
    ("accountId" IS NULL AND "creditCardId" IS NOT NULL)
  );
