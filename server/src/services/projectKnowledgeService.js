const crypto = require('crypto');
const prisma = require('../lib/prisma');

const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
const EMBEDDING_DIMENSIONS = 768;

function hashContent(content) {
  return crypto.createHash('sha256').update(content).digest('hex');
}

async function createEmbedding(text, taskType) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing from server environment.');
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        model: `models/${EMBEDDING_MODEL}`,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: EMBEDDING_DIMENSIONS,
      }),
    }
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      response.status === 429
        ? 'Gemini embedding free-tier quota exceeded. Try again later.'
        : data.error?.message || 'Gemini embedding request failed.'
    );
    error.status = response.status;
    throw error;
  }

  const values = data.embedding?.values;
  if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
    throw new Error('Gemini returned an invalid embedding vector.');
  }

  return values;
}

function toVectorLiteral(values) {
  return `[${values.join(',')}]`;
}

async function upsertDocument(projectId, sourceType, sourceId, content, existingHashes) {
  const contentHash = hashContent(content);
  const key = `${sourceType}:${sourceId}`;
  if (existingHashes.get(key) === contentHash) return;

  const embedding = await createEmbedding(content, 'RETRIEVAL_DOCUMENT');

  await prisma.$executeRawUnsafe(
    `INSERT INTO "ProjectKnowledge" (id, "projectId", "sourceType", "sourceId", content, embedding, "contentHash", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6::vector, $7, NOW())
     ON CONFLICT ("projectId", "sourceType", "sourceId")
     DO UPDATE SET content = EXCLUDED.content, embedding = EXCLUDED.embedding,
                   "contentHash" = EXCLUDED."contentHash", "updatedAt" = NOW()`,
    crypto.randomUUID(), projectId, sourceType, sourceId, content,
    toVectorLiteral(embedding), contentHash
  );
}

async function syncProjectKnowledge(projectId) {
  const [project, tasks, existing] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.task.findMany({
      where: { projectId },
      include: {
        comments: {
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: 'asc' },
        },
        creator: { select: { name: true } },
        assignee: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.$queryRawUnsafe(
      `SELECT "sourceType", "sourceId", "contentHash" FROM "ProjectKnowledge" WHERE "projectId" = $1`,
      projectId
    ),
  ]);

  if (!project) throw new Error('Project not found.');

  const existingHashes = new Map(
    existing.map((row) => [`${row.sourceType}:${row.sourceId}`, row.contentHash])
  );

  const projectContent = [
    `Project: ${project.name}`,
    `Description: ${project.description || 'No description provided.'}`,
  ].join('\n');

  await upsertDocument(projectId, 'PROJECT', project.id, projectContent, existingHashes);

  const taskIds = [];
  const commentIds = [];

  for (const task of tasks) {
    taskIds.push(task.id);
    const commentsText = task.comments.map((comment) =>
      `Comment by ${comment.user?.name || 'Team member'}: ${comment.content}`
    ).join('\n');

    const taskContent = [
      `Project: ${project.name}`,
      `Task: ${task.title}`,
      `Description: ${task.description || 'No description.'}`,
      `Status: ${task.status}`,
      `Priority: ${task.priority}`,
      `Due date: ${task.dueDate ? task.dueDate.toISOString() : 'Not set'}`,
      `Created by: ${task.creator?.name || 'Unknown'}`,
      `Assigned to: ${task.assignee?.name || 'Unassigned'}`,
      commentsText ? `Discussion:\n${commentsText}` : 'No comments yet.',
    ].join('\n');

    await upsertDocument(projectId, 'TASK', task.id, taskContent, existingHashes);

    for (const comment of task.comments) {
      commentIds.push(comment.id);
      const commentContent = [
        `Project: ${project.name}`,
        `Task: ${task.title}`,
        `Task status: ${task.status}`,
        `Comment by ${comment.user?.name || 'Team member'}: ${comment.content}`,
      ].join('\n');
      await upsertDocument(projectId, 'COMMENT', comment.id, commentContent, existingHashes);
    }
  }

  await prisma.$executeRawUnsafe(
    `DELETE FROM "ProjectKnowledge" WHERE "projectId" = $1 AND "sourceType" = 'TASK' AND NOT ("sourceId" = ANY($2::text[]))`,
    projectId, taskIds
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM "ProjectKnowledge" WHERE "projectId" = $1 AND "sourceType" = 'COMMENT' AND NOT ("sourceId" = ANY($2::text[]))`,
    projectId, commentIds
  );

  return { indexedTasks: taskIds.length, indexedComments: commentIds.length };
}

async function retrieveProjectContext(projectId, question, limit = 6) {
  const queryEmbedding = await createEmbedding(question, 'RETRIEVAL_QUERY');
  return prisma.$queryRawUnsafe(
    `SELECT "sourceType", "sourceId", content,
            1 - (embedding <=> $2::vector) AS similarity
     FROM "ProjectKnowledge"
     WHERE "projectId" = $1
     ORDER BY embedding <=> $2::vector
     LIMIT $3`,
    projectId, toVectorLiteral(queryEmbedding), limit
  );
}

module.exports = { syncProjectKnowledge, retrieveProjectContext };
