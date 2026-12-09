import type { Request, Response } from 'express';
import { PERMISSIONS } from '../../auth/constants/Permissions.js';
import ResponseService from '../../util/response.js';

// The fixed catalogue the super admin picks from when building a job. It is a short code
// constant, so it is returned whole rather than paginated.
function list(_req: Request, res: Response): void {
  ResponseService.json(res, 200, 'Permissions', { permissions: PERMISSIONS });
}

export default { list };
