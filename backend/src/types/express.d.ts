import type { AuthContext } from '../modules/auth/roles.decorator';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      authContext?: AuthContext;
    }
  }
}
