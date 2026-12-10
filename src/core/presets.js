(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DefaultPresets = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_PRESETS = [
    {
      id: 'sample-prompt',
      name: 'Sample Prompt',
      prompt: `Write a clear, structured response based on the details below.

### INPUT DETAILS:
- Topic: [Insert Topic, e.g., Product Launch Announcement]
- Target Audience: [Insert Audience, e.g., Small business owners]
- Tone & Style: {{Tone | e.g., Concise, helpful, and professional}}

### INSTRUCTIONS:
Keep the output practical, accurate, and tailored to the details above.`
    }
  ];

  return { DEFAULT_PRESETS };
}));
