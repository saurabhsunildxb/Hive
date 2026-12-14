
const generateTasks = async (req, res) => {
  try {
    const { requirements } = req.body;

    if (typeof requirements !== 'string' || !requirements.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Project requirements are required',
      });
    }

    if (requirements.length > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Requirements must be under 5000 characters',
      });
    }

    if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) {
      return res.status(500).json({
        success: false,
        message: 'AI configuration is missing',
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: 'You are a project management assistant. Generate practical, clearly scoped development tasks from the requirements. Return only valid JSON.',
            }],
          },
          contents: [{
            parts: [{
              text: `Generate 5 to 10 actionable tasks for this project:\n${requirements}`,
            }],
          }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                tasks: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      title: { type: 'STRING' },
                      description: { type: 'STRING' },
                      priority: {
                        type: 'STRING',
                        enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
                      },
                    },
                    required: ['title', 'description', 'priority'],
                  },
                },
              },
              required: ['tasks'],
            },
          },
        }),
      }
    );

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));

      return res.status(response.status === 429 ? 429 : 502).json({
        success: false,
        message: response.status === 429
          ? 'Gemini free-tier quota exceeded. Try again later.'
          : 'AI task generation failed',
      });
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      return res.status(502).json({
        success: false,
        message: 'AI returned an empty response',
      });
    }

    const parsed = JSON.parse(text);

    if (
      !Array.isArray(parsed.tasks) ||
      parsed.tasks.length < 1 ||
      parsed.tasks.length > 10 ||
      !parsed.tasks.every(task =>
        typeof task.title === 'string' &&
        task.title.trim().length > 0 &&
        task.title.length <= 200 &&
        typeof task.description === 'string' &&
        ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(task.priority)
      )
    ) {
      return res.status(502).json({
        success: false,
        message: 'AI returned an invalid task structure',
      });
    }

    return res.json({
      success: true,
      data: { tasks: parsed.tasks },
    });
  } catch (error) {
    console.error('AI task generation error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Unable to generate tasks',
    });
  }
};

module.exports = { generateTasks };
