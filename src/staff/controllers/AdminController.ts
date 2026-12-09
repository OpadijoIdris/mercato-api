import type { Request, Response } from 'express';
import ResponseService from '../../util/response.js';
import { validate } from '../../util/validate.js';
import { createAdminSchema } from '../schemas/AdminSchema.js';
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

export default { create };
