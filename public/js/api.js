// Talking to the app's own server: JSON in, JSON out, a readable Error when it fails.

export async function api(path, options = {}) {
  const init = { method: options.method || 'GET', headers: {} };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    throw new Error('The app did not answer. Is it still running?');
  }
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!response.ok) {
    throw new Error((data && data.error) || options.failure || 'That did not work (' + response.status + ').');
  }
  return data;
}

export const get = (path, failure) => api(path, { failure });
export const post = (path, body, failure) => api(path, { method: 'POST', body, failure });
export const remove = (path, failure) => api(path, { method: 'DELETE', failure });
