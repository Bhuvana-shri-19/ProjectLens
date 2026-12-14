const assert = require('assert');
const {
  readHeaderCaseInsensitive,
  parseDurationToMs,
  formatDurationHuman,
  extractRateLimitInfo,
  classifyGroqLimitError,
  isPayloadOrContextError,
  analyzeWithAI,
} = require('./aiHelper');

function buildSampleRepoData() {
  return {
    name: 'sample-repo',
    description: 'Sample repo for AI helper rate-limit tests',
    language: 'JavaScript',
    stars: 5,
    totalFiles: 3,
    readme: '# Sample Repo\nA small Node.js app.',
    dependencies: ['express'],
    folderStructure: ['index.js', 'package.json', 'README.md'],
    sourceFiles: [
      {
        path: 'index.js',
        content: 'const express = require("express");\nmodule.exports = express();\n',
      },
    ],
  };
}

async function runTests() {
  // 1. Case-insensitive header parsing + duration helpers
  {
    const plainHeaders = {
      'Retry-After': '12',
      'X-RateLimit-Limit-Requests': '100',
      'X-RateLimit-Remaining-Requests': '0',
      'X-RateLimit-Reset-Requests': '14m24s',
      'X-RateLimit-Limit-Tokens': '8000',
      'X-RateLimit-Remaining-Tokens': '1200',
      'X-RateLimit-Reset-Tokens': '547ms',
    };

    assert.strictEqual(readHeaderCaseInsensitive(plainHeaders, 'retry-after'), '12');
    assert.strictEqual(readHeaderCaseInsensitive(plainHeaders, 'x-ratelimit-reset-requests'), '14m24s');

    const mapHeaders = new Headers({
      'retry-after': '7',
      'x-ratelimit-remaining-tokens': '0',
      'x-ratelimit-reset-tokens': '2h15m',
    });
    assert.strictEqual(readHeaderCaseInsensitive(mapHeaders, 'RETRY-AFTER'), '7');
    assert.strictEqual(readHeaderCaseInsensitive(mapHeaders, 'X-RateLimit-Reset-Tokens'), '2h15m');

    assert.strictEqual(parseDurationToMs('7'), 7000);
    assert.strictEqual(parseDurationToMs('547ms'), 547);
    assert.strictEqual(parseDurationToMs('14m24s'), (14 * 60 + 24) * 1000);
    assert.strictEqual(parseDurationToMs('2h15m'), (2 * 3600 + 15 * 60) * 1000);
    assert.strictEqual(formatDurationHuman(7000), '7s');
    assert.strictEqual(formatDurationHuman((14 * 60 + 24) * 1000), '14m 24s');

    const info = extractRateLimitInfo({
      status: 429,
      headers: plainHeaders,
      message: 'Rate limit reached, try again in 5s',
    });
    assert.strictEqual(info.retryAfterHeaderMs, 12000);
    assert.strictEqual(info.remainingRequestsNum, 0);
    assert.strictEqual(info.resetRequestsMs, (14 * 60 + 24) * 1000);
    assert.strictEqual(info.remainingTokensNum, 1200);
    assert.strictEqual(info.resetTokensMs, 547);
    assert.strictEqual(info.messageHintMs, 5000);

    console.log('1. Header parsing & duration helpers: PASS');
  }

  // 2. classifyGroqLimitError separates all 5 limit classes + context_window + null
  {
    assert.strictEqual(
      classifyGroqLimitError({
        status: 413,
        message: 'Request entity too large for model tokens per minute',
      }),
      'tpm_throttle'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        code: 'rate_limit_exceeded',
        message: 'Rate limit reached for model on tokens per min (TPM): Limit 8000, Requested 4200.',
        headers: {
          'x-ratelimit-remaining-tokens': '0',
          'x-ratelimit-reset-tokens': '7.5s',
        },
      }),
      'tpm_throttle'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        code: 'rate_limit_exceeded',
        message: 'Rate limit reached for tokens per day (TPD): Limit 100000.',
      }),
      'tpd_limit'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        code: 'rate_limit_exceeded',
        type: 'tokens',
        message: 'Daily token quota exceeded, please try again later.',
        headers: {
          'x-ratelimit-remaining-tokens': '0',
          'x-ratelimit-reset-tokens': '3h10m',
        },
      }),
      'tpd_limit'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        code: 'rate_limit_exceeded',
        message: 'Rate limit reached for requests per day (RPD): Limit 100.',
      }),
      'rpd_limit'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        code: 'rate_limit_exceeded',
        message: 'Rate limit reached for requests.',
        headers: {
          'x-ratelimit-limit-requests': '100',
          'x-ratelimit-remaining-requests': '0',
          'x-ratelimit-reset-requests': '14m24s',
          'x-ratelimit-remaining-tokens': '8000',
        },
      }),
      'rpd_limit'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        code: 'insufficient_quota',
        message: 'You exceeded your current quota, please check your plan and billing details.',
      }),
      'billing_quota'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        code: 'billing_hard_limit_reached',
        message: 'Billing hard limit reached.',
      }),
      'billing_quota'
    );

    // Generic 429 or bare word "quota" in non-billing message must NOT become billing_quota
    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        message: 'Rate limit quota temporarily reached.',
      }),
      'unknown_429'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 429,
        message: 'Too many requests',
      }),
      'unknown_429'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 400,
        code: 'context_length_exceeded',
        message: 'Please reduce the length of the messages.',
      }),
      'context_window'
    );

    assert.strictEqual(
      classifyGroqLimitError({
        status: 500,
        message: 'Internal server error',
      }),
      null
    );

    assert.strictEqual(isPayloadOrContextError({ status: 400, code: 'context_length_exceeded' }), true);
    assert.strictEqual(isPayloadOrContextError({ status: 413, message: 'Payload too large' }), true);
    assert.strictEqual(
      isPayloadOrContextError({
        status: 429,
        code: 'rate_limit_exceeded',
        message: 'Rate limit reached for requests per day (RPD)',
      }),
      false
    );
    assert.strictEqual(
      isPayloadOrContextError({
        status: 429,
        code: 'insufficient_quota',
        message: 'Billing credits exhausted',
      }),
      false
    );

    console.log('2. classifyGroqLimitError & isPayloadOrContextError: PASS');
  }

  // 3. analyzeWithAI error mapping + no futile tier cascade on TPD/RPD/billing/unknown_429 + secret redaction
  {
    const repoData = buildSampleRepoData();

    // 3a. TPD limit -> immediate GROQ_TPD_LIMIT without falling back across tiers
    let tpdCalls = 0;
    await assert.rejects(
      () =>
        analyzeWithAI(repoData, {
          groqClient: {
            chat: {
              completions: {
                create: async () => {
                  tpdCalls += 1;
                  const err = new Error('Rate limit reached for tokens per day (TPD)');
                  err.status = 429;
                  err.headers = { 'x-ratelimit-reset-tokens': '2h15m' };
                  throw err;
                },
              },
            },
          },
        }),
      (err) => {
        assert.strictEqual(err.code, 'GROQ_TPD_LIMIT');
        assert.strictEqual(err.statusCode, 429);
        assert.strictEqual(err.limitType, 'tpd_limit');
        assert(err.message.includes('daily token limit (TPD)'), err.message);
        assert(err.message.includes('2h 15m'), err.message);
        return true;
      }
    );
    assert.strictEqual(tpdCalls, 1);

    // 3b. RPD limit -> immediate GROQ_RPD_LIMIT without falling back across tiers
    let rpdCalls = 0;
    await assert.rejects(
      () =>
        analyzeWithAI(repoData, {
          groqClient: {
            chat: {
              completions: {
                create: async () => {
                  rpdCalls += 1;
                  const err = new Error('Daily request limit reached.');
                  err.status = 429;
                  err.headers = {
                    'x-ratelimit-remaining-requests': '0',
                    'x-ratelimit-reset-requests': '14m24s',
                    'x-ratelimit-remaining-tokens': '8000',
                  };
                  throw err;
                },
              },
            },
          },
        }),
      (err) => {
        assert.strictEqual(err.code, 'GROQ_RPD_LIMIT');
        assert.strictEqual(err.statusCode, 429);
        assert.strictEqual(err.limitType, 'rpd_limit');
        assert(err.message.includes('daily request limit (RPD)'), err.message);
        assert(err.message.includes('14m 24s'), err.message);
        return true;
      }
    );
    assert.strictEqual(rpdCalls, 1);

    // 3c. Billing quota -> immediate GROQ_QUOTA_EXCEEDED without retrying tiers
    let billingCalls = 0;
    await assert.rejects(
      () =>
        analyzeWithAI(repoData, {
          groqClient: {
            chat: {
              completions: {
                create: async () => {
                  billingCalls += 1;
                  const err = new Error('You exceeded your current quota, check billing');
                  err.status = 429;
                  err.code = 'insufficient_quota';
                  throw err;
                },
              },
            },
          },
        }),
      (err) => {
        assert.strictEqual(err.code, 'GROQ_QUOTA_EXCEEDED');
        assert.strictEqual(err.statusCode, 429);
        assert.strictEqual(err.limitType, 'billing_quota');
        return true;
      }
    );
    assert.strictEqual(billingCalls, 1);

    // 3d. Unknown 429 -> GROQ_RATE_LIMIT with limitType unknown_429, no billing misclassification
    let unknownCalls = 0;
    await assert.rejects(
      () =>
        analyzeWithAI(repoData, {
          groqClient: {
            chat: {
              completions: {
                create: async () => {
                  unknownCalls += 1;
                  const err = new Error('Rate limit quota hit temporarily; bearer gsk_secret_1234567890');
                  err.status = 429;
                  err.headers = { 'retry-after': '9' };
                  throw err;
                },
              },
            },
          },
        }),
      (err) => {
        assert.strictEqual(err.code, 'GROQ_RATE_LIMIT');
        assert.strictEqual(err.statusCode, 429);
        assert.strictEqual(err.limitType, 'unknown_429');
        assert(err.message.includes('9s'), err.message);
        assert(!err.message.includes('gsk_secret_1234567890'), 'Must never expose secret key');
        return true;
      }
    );
    assert.strictEqual(unknownCalls, 1);

    // 3e. Rolling TPM 429 -> GROQ_RATE_LIMIT with limitType tpm_throttle
    let tpm429Calls = 0;
    await assert.rejects(
      () =>
        analyzeWithAI(repoData, {
          groqClient: {
            chat: {
              completions: {
                create: async () => {
                  tpm429Calls += 1;
                  const err = new Error('Rate limit reached for tokens per min (TPM)');
                  err.status = 429;
                  err.headers = { 'x-ratelimit-reset-tokens': '6s' };
                  throw err;
                },
              },
            },
          },
        }),
      (err) => {
        assert.strictEqual(err.code, 'GROQ_RATE_LIMIT');
        assert.strictEqual(err.statusCode, 429);
        assert.strictEqual(err.limitType, 'tpm_throttle');
        assert(err.message.includes('tokens-per-minute (TPM)'), err.message);
        assert(err.message.includes('6s'), err.message);
        return true;
      }
    );
    assert.strictEqual(tpm429Calls, 1);

    // 3f. 413 Payload Too Large -> retries smaller tier then succeeds
    let tierCalls = 0;
    const okResult = await analyzeWithAI(repoData, {
      groqClient: {
        chat: {
          completions: {
            create: async () => {
              tierCalls += 1;
              if (tierCalls === 1) {
                const err = new Error('Request entity too large');
                err.status = 413;
                throw err;
              }
              return {
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        impressivenessScore: 80,
                        scoreBreakdown: {
                          codeQuality: 80,
                          architecture: 80,
                          practicality: 80,
                          documentation: 80,
                        },
                        summary: 'Clean Express setup.',
                        strengths: ['Minimal structure'],
                        weaknesses: ['No tests'],
                        improvements: ['Add unit tests'],
                        interviewQuestions: ['How would you handle errors?'],
                      }),
                    },
                  },
                ],
              };
            },
          },
        },
      },
    });
    assert.strictEqual(tierCalls, 2);
    assert.strictEqual(okResult.impressivenessScore, 80);

    console.log('3. analyzeWithAI rate-limit mapping & tier handling: PASS');
  }

  console.log('ALL AI HELPER TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
