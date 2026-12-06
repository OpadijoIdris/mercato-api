import type { Request, Response } from 'express';
import ResponseService from '../../util/response.js';
import { validate } from '../../util/validate.js';
import { listCustomersQuerySchema, updateCustomerSchema } from '../schemas/UserSchema.js';
import UserService from '../services/UserService.js';

async function list(req: Request, res: Response): Promise<void> {
  const query = validate(listCustomersQuerySchema, req.query);
  const result = await UserService.listCustomers(query);
  ResponseService.json(res, 200, 'Customers', result);
}

async function getOne(req: Request<{ id: string }>, res: Response): Promise<void> {
  const customer = await UserService.getCustomer(req.params.id);
  ResponseService.json(res, 200, 'Customer', customer);
}

async function update(req: Request<{ id: string }>, res: Response): Promise<void> {
  const input = validate(updateCustomerSchema, req.body ?? {});
  const customer = await UserService.updateCustomer(req.params.id, input);
  ResponseService.json(res, 200, 'Customer updated', customer);
}

export default { list, getOne, update };
