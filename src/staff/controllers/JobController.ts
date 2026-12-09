import type { Request, Response } from 'express';
import ResponseService from '../../util/response.js';
import { validate } from '../../util/validate.js';
import { createJobSchema, listJobsQuerySchema, updateJobSchema } from '../schemas/JobSchema.js';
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

async function getOne(req: Request<{ id: string }>, res: Response): Promise<void> {
  const job = await JobService.getById(req.params.id);
  ResponseService.json(res, 200, 'Job', job);
}

async function update(req: Request<{ id: string }>, res: Response): Promise<void> {
  const input = validate(updateJobSchema, req.body ?? {});
  const job = await JobService.update(req.params.id, input);
  ResponseService.json(res, 200, 'Job updated', job);
}

async function remove(req: Request<{ id: string }>, res: Response): Promise<void> {
  await JobService.remove(req.params.id);
  ResponseService.json(res, 200, 'Job deleted', null);
}

export default { list, getOne, create, update, remove };
