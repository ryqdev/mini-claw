import cron, { type ScheduledTask } from "node-cron";
import type { Bot } from "grammy";

interface CronJob {
  id: number;
  userId: number;
  expression: string;
  message: string;
  task: ScheduledTask;
}

let nextId = 1;
const jobs: CronJob[] = [];

export function addCronJob(
  bot: Bot,
  userId: number,
  chatId: number,
  expression: string,
  message: string
): CronJob {
  const id = nextId++;
  const task = cron.schedule(expression, async () => {
    try {
      await bot.api.sendMessage(chatId, `[cron #${id}] ${message}`);
    } catch (err) {
      console.error(`Cron #${id} send error:`, err);
    }
  });

  const job: CronJob = { id, userId, expression, message, task };
  jobs.push(job);
  return job;
}

export function listCronJobs(userId: number): CronJob[] {
  return jobs.filter((j) => j.userId === userId);
}

export function removeCronJob(userId: number, id: number): boolean {
  const idx = jobs.findIndex((j) => j.id === id && j.userId === userId);
  if (idx === -1) return false;
  jobs[idx].task.stop();
  jobs.splice(idx, 1);
  return true;
}
