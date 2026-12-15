// What the tests of the kind cognito share: Cognito and the account service answered by a fetch of
// the test's own, and tokens as the pool makes them (unsigned: the page checks no signature).

// an unsigned jwt of the claims given: what the page reads of a token (it checks no signature)
export function jwtMake(claims) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none' })}.${part(claims)}.x`;
}

export function tokenAnswerMake({ sub = 'sub-ada', userName = 'ada@example.com', amr = ['pwd'], refreshToken = 'refresh-1', jti = 'jti-1' } = {}) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return {
    AuthenticationResult: {
      AccessToken: jwtMake({ sub, username: userName, exp, amr, origin_jti: jti, 'cognito:groups': ['doc-page-user'] }),
      IdToken: jwtMake({ sub, 'cognito:username': userName, email: userName, name: 'Ada', exp, amr }),
      RefreshToken: refreshToken, ExpiresIn: 3600,
    },
  };
}

// fetch replaced for one test: answerOf({ url, target, body }) -> { status?, body }; every request is noted
export async function fetchRun(answerOf, run) {
  const before = globalThis.fetch;
  const callList = [];
  globalThis.fetch = async (url, init = {}) => {
    const headers = init.headers ?? {};
    const call = {
      url: String(url), method: init.method ?? 'GET', headers,
      target: String(headers['X-Amz-Target'] ?? '').replace('AWSCognitoIdentityProviderService.', ''),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    callList.push(call);
    const answer = answerOf(call);
    return { status: answer.status ?? 200, ok: (answer.status ?? 200) < 300, json: async () => answer.body };
  };
  try {
    return await run(callList);
  } finally {
    globalThis.fetch = before;
  }
}

