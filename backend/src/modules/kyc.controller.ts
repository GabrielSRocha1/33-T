import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { audit, bad, notify, sandboxOnly, unprocessable, v } from '../common/core';
import { encrypt, sha256 } from '../common/crypto';
import { db, documents, kycCases, users } from '../db/db';
import { integrations } from '../integrations/adapters';

export const DOC_TYPES = ['ID_FRONT', 'ID_BACK', 'PROOF_ADDRESS', 'SELFIE', 'LIVENESS', 'COMPANY_DOC'] as const;
const MIMES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_BYTES = 5 * 1024 * 1024;
const REQUIRED = ['ID_FRONT', 'ID_BACK', 'SELFIE', 'LIVENESS'];
const EDITABLE = ['PENDING_DOCUMENTS', 'CORRECTION_REQUESTED'];

const fileSchema = z.object({
  fileName: z.string({ error: 'Nome do arquivo ausente.' }).trim().min(1).max(160),
  mimeType: z.string().refine((m) => MIMES.includes(m), 'Formato não aceito. Envie JPG, PNG, WEBP ou PDF.'),
  dataBase64: z.string({ error: 'Arquivo ausente.' }).min(20, 'Arquivo vazio ou inválido.'),
});

export async function getCase(userId: string) {
  let [k] = await db.select().from(kycCases).where(eq(kycCases.userId, userId));
  if (!k) [k] = await db.insert(kycCases).values({ userId, provider: integrations.kyc.name, mode: integrations.kyc.mode }).returning();
  return k;
}

async function storeDoc(userId: string, caseId: string, type: string, f: z.infer<typeof fileSchema>) {
  const raw = Buffer.from(f.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (!raw.length) throw bad('Arquivo vazio ou inválido.');
  if (raw.length > MAX_BYTES) throw bad('Arquivo muito grande. O limite é de 5 MB.');
  await db.delete(documents).where(and(eq(documents.userId, userId), eq(documents.type, type)));
  const [doc] = await db.insert(documents).values({ userId, kycCaseId: caseId, type, fileName: f.fileName, mimeType: f.mimeType, size: raw.length, sha256: sha256(raw), contentEnc: encrypt(raw) }).returning({ id: documents.id, type: documents.type, fileName: documents.fileName, size: documents.size, createdAt: documents.createdAt });
  return doc;
}

export async function kycView(userId: string) {
  const k = await getCase(userId);
  const docs = await db.select({ id: documents.id, type: documents.type, fileName: documents.fileName, mimeType: documents.mimeType, size: documents.size, createdAt: documents.createdAt }).from(documents).where(eq(documents.userId, userId));
  const have = new Set(docs.map((d) => d.type));
  return {
    id: k.id, status: k.status, mode: k.mode, provider: k.provider, score: k.score, faceMatch: k.faceMatch, livenessPassed: k.livenessPassed, reason: k.reason,
    submittedAt: k.submittedAt, decidedAt: k.decidedAt, history: k.history, documents: docs,
    steps: REQUIRED.map((t) => ({ type: t, done: have.has(t) })), missing: REQUIRED.filter((t) => !have.has(t)), canEdit: EDITABLE.includes(k.status),
    sandboxNotice: k.mode === 'SANDBOX' ? 'Verificação em SANDBOX: score, biometria e prova de vida são resultados demonstrativos, sem consulta a bureaus reais.' : null,
  };
}

export async function decideKyc(userId: string, decision: 'APPROVED' | 'REJECTED' | 'CORRECTION_REQUESTED', reason: string | null, by: string | null, origin: string) {
  const k = await getCase(userId);
  const history = [...(k.history as any[]), { at: new Date().toISOString(), status: decision, reason, origin }];
  await db.update(kycCases).set({ status: decision, reason, reviewedBy: by, decidedAt: new Date(), history }).where(eq(kycCases.id, k.id));
  const msg = { APPROVED: ['Identidade verificada', 'Seu cadastro foi aprovado. Você já pode abrir sua conta 33T Invest.'], REJECTED: ['Cadastro não aprovado', reason || 'Não foi possível validar sua identidade.'], CORRECTION_REQUESTED: ['Correção necessária', reason || 'Reenvie os documentos solicitados.'] }[decision];
  await notify(userId, msg[0], msg[1]);
}

@Controller('kyc')
export class KycController {
  @Get()
  status(@Req() req: any) { return kycView(req.user.id); }

  @Post('documents')
  async upload(@Body() body: unknown, @Req() req: any) {
    const d = v(fileSchema.extend({ type: z.enum(['ID_FRONT', 'ID_BACK', 'PROOF_ADDRESS', 'COMPANY_DOC'], { error: 'Tipo de documento inválido.' }) }), body);
    const k = await getCase(req.user.id);
    if (!EDITABLE.includes(k.status)) throw unprocessable('Seu cadastro está em análise ou já foi concluído; não é possível alterar documentos.');
    const doc = await storeDoc(req.user.id, k.id, d.type, d);
    await audit(req, 'KYC_DOCUMENT_UPLOADED', 'document', doc.id, { type: d.type });
    return doc;
  }

  @Post('selfie')
  async selfie(@Body() body: unknown, @Req() req: any) {
    const d = v(fileSchema, body);
    if (!d.mimeType.startsWith('image/')) throw bad('A selfie deve ser uma imagem.');
    const k = await getCase(req.user.id);
    if (!EDITABLE.includes(k.status)) throw unprocessable('Seu cadastro está em análise ou já foi concluído.');
    const doc = await storeDoc(req.user.id, k.id, 'SELFIE', d);
    await audit(req, 'KYC_SELFIE_CAPTURED', 'document', doc.id);
    return doc;
  }

  @Post('liveness')
  async liveness(@Body() body: unknown, @Req() req: any) {
    const d = v(fileSchema.extend({ challenges: z.array(z.string()).min(2, 'Conclua todos os desafios da prova de vida.') }), body);
    if (!d.mimeType.startsWith('image/')) throw bad('A prova de vida deve conter imagens da câmera.');
    const k = await getCase(req.user.id);
    if (!EDITABLE.includes(k.status)) throw unprocessable('Seu cadastro está em análise ou já foi concluído.');
    const doc = await storeDoc(req.user.id, k.id, 'LIVENESS', d);
    await audit(req, 'KYC_LIVENESS_DONE', 'document', doc.id, { challenges: d.challenges });
    return { ...doc, challenges: d.challenges, mode: k.mode };
  }

  @Post('submit')
  async submit(@Req() req: any) {
    const view = await kycView(req.user.id);
    if (!view.canEdit) throw unprocessable('Seu cadastro já foi enviado para análise.');
    if (view.missing.length) throw unprocessable('Envie todos os itens obrigatórios antes de concluir: ' + view.missing.join(', ') + '.', 'KYC_INCOMPLETE');
    const [u] = await db.select().from(users).where(eq(users.id, req.user.id));
    const r = await integrations.kyc.createCheck({ userId: u.id, fullName: u.fullName, documentTypes: view.documents.map((x) => x.type) });
    const history = [...(view.history as any[]), { at: new Date().toISOString(), status: 'IN_REVIEW', origin: `provider:${r.provider}` }];
    await db.update(kycCases).set({ status: 'IN_REVIEW', submittedAt: new Date(), providerRef: r.ref, provider: r.provider, mode: r.mode, score: r.score, faceMatch: r.faceMatch, livenessPassed: r.livenessPassed, reason: null, history }).where(eq(kycCases.id, view.id));
    await audit(req, 'KYC_SUBMITTED', 'kyc', view.id, { providerRef: r.ref, mode: r.mode });
    await notify(u.id, 'Cadastro em análise', 'Recebemos seus documentos. Você será avisado sobre o resultado.');
    return kycView(u.id);
  }

  // Apenas sandbox: simula a decisão do provedor/analista para permitir testes de ponta a ponta.
  @Post('sandbox/decision')
  async sandboxDecision(@Body() body: unknown, @Req() req: any) {
    sandboxOnly();
    const d = v(z.object({ decision: z.enum(['APPROVED', 'REJECTED', 'CORRECTION_REQUESTED'], { error: 'Decisão inválida.' }), reason: z.string().max(300).optional() }), body);
    const k = await getCase(req.user.id);
    if (k.status !== 'IN_REVIEW') throw unprocessable('A simulação só é possível com o cadastro em análise.');
    await decideKyc(req.user.id, d.decision, d.reason || (d.decision === 'APPROVED' ? null : 'Resultado simulado em sandbox.'), null, 'sandbox');
    await audit(req, 'KYC_SANDBOX_DECISION', 'kyc', k.id, { decision: d.decision });
    return kycView(req.user.id);
  }
}
