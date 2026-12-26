// Test entry: the real worker plus a switch that emulates an exhausted KV write quota.
import worker, { ReminderQueue } from '../../worker/reminder-worker.js';
export { ReminderQueue };
export default {
  fetch(request, env, ctx) {
    if (request.headers.get('x-test-kv-readonly') === '1') {
      const kv = env.REMINDERS_KV;
      const fail = async () => {
        throw new Error('KV put() limit exceeded for the day.');
      };
      env = {
        ...env,
        REMINDERS_KV: { get: kv.get.bind(kv), list: kv.list.bind(kv), put: fail, delete: fail },
      };
    }
    return worker.fetch(request, env, ctx);
  },
};
