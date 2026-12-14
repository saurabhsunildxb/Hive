const { syncProjectKnowledge, retrieveProjectContext } = require('../services/projectKnowledgeService');

async function askProjectAssistant(req, res) {
  try {
    const { question } = req.body;

    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ success: false, message: 'Enter a question first.' });
    }
    if (question.trim().length > 1500) {
      return res.status(400).json({ success: false, message: 'Question must be under 1500 characters.' });
    }
    if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) {
      return res.status(500).json({ success: false, message: 'AI configuration is missing.' });
    }

    const indexing = await syncProjectKnowledge(req.project.id);
    const matches = await retrieveProjectContext(req.project.id, question.trim(), 6);

    if (!matches.length) {
      return res.json({
        success: true,
        data: {
          answer: 'I could not find any project information to answer that yet. Add a project description, tasks or comments and try again.',
          sources: [],
          indexing,
        },
      });
    }

    const context = matches.map((item, index) =>
      `[Source ${index + 1} | ${item.sourceType} | relevance ${(Number(item.similarity) * 100).toFixed(1)}%]\n${item.content}`
    ).join('\n\n---\n\n');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: 'You are Hive, an assistant for a project management workspace. Answer using only the supplied project context. Do not invent tasks, dates, owners, decisions, or progress. If the context does not contain the answer, clearly say that you cannot find that information in this project. Be concise and specific. Cite relevant source labels such as [Source 1] in your answer.',
            }],
          },
          contents: [{
            role: 'user',
            parts: [{ text: `PROJECT CONTEXT:\n${context}\n\nQUESTION:\n${question.trim()}` }],
          }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
        }),
      }
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status === 429 ? 429 : 502).json({
        success: false,
        message: response.status === 429
          ? 'Gemini free-tier quota exceeded. Try again later.'
          : 'Project assistant could not generate an answer.',
      });
    }

    const answer = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim();
    if (!answer) {
      return res.status(502).json({ success: false, message: 'Gemini returned an empty answer.' });
    }

    return res.json({
      success: true,
      data: {
        answer,
        sources: matches.map((item) => ({
          type: item.sourceType,
          id: item.sourceId,
          similarity: Number(Number(item.similarity).toFixed(3)),
        })),
        indexing,
      },
    });
  } catch (error) {
    console.error('[Project Assistant Error]', error.message);
    const status = error.status === 429 ? 429 : 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'Unable to answer this project question.',
    });
  }
}

module.exports = { askProjectAssistant };
