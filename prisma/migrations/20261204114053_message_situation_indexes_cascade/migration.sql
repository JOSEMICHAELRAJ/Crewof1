-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Client" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "freelancerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "company" TEXT,
    "trustScore" INTEGER NOT NULL DEFAULT 20,
    "autonomyLevel" INTEGER NOT NULL DEFAULT 0,
    "manualOverride" BOOLEAN NOT NULL DEFAULT false,
    "maxDiscountPctOverride" INTEGER,
    "maxDelayDaysOverride" INTEGER,
    "toneOverride" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Client_freelancerId_fkey" FOREIGN KEY ("freelancerId") REFERENCES "Freelancer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Client" ("autonomyLevel", "company", "createdAt", "email", "freelancerId", "id", "manualOverride", "maxDelayDaysOverride", "maxDiscountPctOverride", "name", "toneOverride", "trustScore") SELECT "autonomyLevel", "company", "createdAt", "email", "freelancerId", "id", "manualOverride", "maxDelayDaysOverride", "maxDiscountPctOverride", "name", "toneOverride", "trustScore" FROM "Client";
DROP TABLE "Client";
ALTER TABLE "new_Client" RENAME TO "Client";
CREATE INDEX "Client_freelancerId_idx" ON "Client"("freelancerId");
CREATE TABLE "new_Invoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "amountPaid" REAL NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL,
    "dueDate" DATETIME NOT NULL,
    "paidAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Invoice" ("amount", "amountPaid", "clientId", "createdAt", "description", "dueDate", "id", "paidAt", "status") SELECT "amount", "amountPaid", "clientId", "createdAt", "description", "dueDate", "id", "paidAt", "status" FROM "Invoice";
DROP TABLE "Invoice";
ALTER TABLE "new_Invoice" RENAME TO "Invoice";
CREATE INDEX "Invoice_clientId_status_idx" ON "Invoice"("clientId", "status");
CREATE INDEX "Invoice_status_dueDate_idx" ON "Invoice"("status", "dueDate");
CREATE TABLE "new_Message" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "situationType" TEXT,
    "escalationReason" TEXT,
    "resolvedAt" DATETIME,
    "resolutionNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Message" ("clientId", "content", "createdAt", "id", "invoiceId", "sender", "status") SELECT "clientId", "content", "createdAt", "id", "invoiceId", "sender", "status" FROM "Message";
DROP TABLE "Message";
ALTER TABLE "new_Message" RENAME TO "Message";
CREATE INDEX "Message_clientId_status_idx" ON "Message"("clientId", "status");
CREATE INDEX "Message_status_createdAt_idx" ON "Message"("status", "createdAt");
CREATE INDEX "Message_invoiceId_createdAt_idx" ON "Message"("invoiceId", "createdAt");
CREATE TABLE "new_TrustEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "messageId" TEXT,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrustEvent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TrustEvent_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_TrustEvent" ("clientId", "createdAt", "delta", "id", "messageId", "reason") SELECT "clientId", "createdAt", "delta", "id", "messageId", "reason" FROM "TrustEvent";
DROP TABLE "TrustEvent";
ALTER TABLE "new_TrustEvent" RENAME TO "TrustEvent";
CREATE INDEX "TrustEvent_clientId_createdAt_idx" ON "TrustEvent"("clientId", "createdAt");
CREATE INDEX "TrustEvent_messageId_idx" ON "TrustEvent"("messageId");
CREATE TABLE "new_TrustHearing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "triggerReason" TEXT NOT NULL,
    "evidenceJson" TEXT NOT NULL,
    "prosecution" TEXT NOT NULL,
    "defense" TEXT NOT NULL,
    "verdict" TEXT NOT NULL,
    "reasoning" TEXT NOT NULL,
    "conditions" TEXT,
    "fromLevel" INTEGER NOT NULL,
    "toLevel" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrustHearing_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TrustHearing" ("clientId", "conditions", "createdAt", "defense", "evidenceJson", "fromLevel", "id", "prosecution", "reasoning", "toLevel", "triggerReason", "verdict") SELECT "clientId", "conditions", "createdAt", "defense", "evidenceJson", "fromLevel", "id", "prosecution", "reasoning", "toLevel", "triggerReason", "verdict" FROM "TrustHearing";
DROP TABLE "TrustHearing";
ALTER TABLE "new_TrustHearing" RENAME TO "TrustHearing";
CREATE INDEX "TrustHearing_clientId_createdAt_idx" ON "TrustHearing"("clientId", "createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
