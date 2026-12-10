import type { Request, Response } from 'express';
import ResponseService from '../../util/response.js';
import { validate } from '../../util/validate.js';
import {
  createAdminSchema,
  listAdminsQuerySchema,
  replaceAdminJobsSchema,
} from '../schemas/AdminSchema.js';
import AdminService from '../services/AdminService.js';

async function create(req: Request, res: Response): Promise<void> {
  const input = validate(createAdminSchema, req.body ?? {});
  const result = await AdminService.create(input);
  ResponseService.json(
    res,
    201,
    'Admin created. Share the secret key: it is shown only once',
    result,
  );
}

async function replaceJobs(req: Request<{ id: string }>, res: Response): Promise<void> {
  const { jobIds } = validate(replaceAdminJobsSchema, req.body ?? {});
  const admin = await AdminService.replaceJobs(req.params.id, jobIds);
  ResponseService.json(res, 200, 'Admin jobs updated', admin);
}

async function deactivate(req: Request<{ id: string }>, res: Response): Promise<void> {
  const admin = await AdminService.deactivate(req.params.id);
  ResponseService.json(res, 200, 'Admin deactivated', admin);
}

async function reactivate(req: Request<{ id: string }>, res: Response): Promise<void> {
  const admin = await AdminService.reactivate(req.params.id);
  ResponseService.json(res, 200, 'Admin reactivated', admin);
}

async function resetKey(req: Request<{ id: string }>, res: Response): Promise<void> {
  const result = await AdminService.resetKey(req.params.id);
  ResponseService.json(res, 200, 'New secret key issued. It is shown only once', result);
}

async function list(req: Request, res: Response): Promise<void> {
  const query = validate(listAdminsQuerySchema, req.query);
  const result = await AdminService.list(query);
  ResponseService.json(res, 200, 'Admins', result);
}

async function getOne(req: Request<{ id: string }>, res: Response): Promise<void> {
  const admin = await AdminService.getById(req.params.id);
  ResponseService.json(res, 200, 'Admin', admin);
}

async function remove(req: Request<{ id: string }>, res: Response): Promise<void> {
  await AdminService.remove(req.params.id);
  ResponseService.json(res, 200, 'Admin deleted', null);
}

export default { list, getOne, create, replaceJobs, deactivate, reactivate, resetKey, remove };
