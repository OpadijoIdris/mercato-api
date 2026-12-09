import type { Request, Response } from 'express';
import ResponseService from '../../util/response.js';
import { validate } from '../../util/validate.js';
import { createJobSchema, listJobsQuerySchema } from '../schemas/JobSchema.js';
import JobService from '../services/JobService.js';

async function list(req: Request, res: Response): Promise<void> {
  const query = validate(listJobsQuerySchema, req.query);
  const result = await JobService.list(query);
  ResponseService.json(res, 200, 'Jobs', result);
}

async function create(req: Request, res: Response): Promise<void> {
  const input = validate(createJobSchema, req.body ?? {});
  const job = await JobService.create(input);
  ResponseService.json(res, 201, 'Job created', job);
}

export default { list, create };
