'use strict';
/**
 * jobs.js — active install/update jobs with progress and cancellation,
 * pushed to the renderer over IPC.
 */

class JobManager {
  constructor(send) {
    this.send = send || (() => {});   // fn(event, payload)
    this.jobs = new Map();
    this._seq = 0;
  }

  create(type, label) {
    const id = `job-${Date.now()}-${++this._seq}`;
    const job = { id, type, label, status: 'running', progress: 0, detail: '', error: null, startedAt: Date.now() };
    this.jobs.set(id, job);
    this._emit(job);
    return job;
  }

  update(id, patch) {
    const job = this.jobs.get(id);
    if (!job) return;
    Object.assign(job, patch);
    this._emit(job);
  }

  progress(id, received, total, detail) {
    const job = this.jobs.get(id);
    if (!job) return;
    job.progress = total ? Math.min(99, Math.round((received / total) * 100)) : job.progress;
    if (detail !== undefined) job.detail = detail;
    this._emit(job);
  }

  done(id, result) {
    const job = this.jobs.get(id);
    if (!job) return result;
    job.status = 'done';
    job.progress = 100;
    job.result = result || null;
    job.finishedAt = Date.now();
    this._emit(job);
    setTimeout(() => this.jobs.delete(id), 60000);
    return job;
  }

  fail(id, err) {
    const job = this.jobs.get(id);
    if (!job) throw err;
    job.status = 'error';
    job.error = String((err && err.message) || err);
    job.finishedAt = Date.now();
    this._emit(job);
    setTimeout(() => this.jobs.delete(id), 120000);
    return job;
  }

  cancel(id) {
    const job = this.jobs.get(id);
    if (job && job.status === 'running') {
      job.status = 'cancelling';
      this._emit(job);
      if (typeof job.onCancel === 'function') job.onCancel();
    }
  }

  snapshot() { return [...this.jobs.values()]; }

  _emit(job) {
    this.send('job', {
      id: job.id, type: job.type, label: job.label, status: job.status,
      progress: job.progress, detail: job.detail, error: job.error,
    });
  }
}

module.exports = { JobManager };
