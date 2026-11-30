import {fail} from '../utils/errors.js';
export const authenticate=auth=>async(req,res,next)=>{const value=req.headers.authorization;if(!value?.startsWith('Bearer '))fail(401,'UNAUTHENTICATED','Bearer authentication is required.');req.user=await auth.authenticate(value.slice(7));next();};
export const role=expected=>(req,res,next)=>{if(req.user.role!==expected)fail(403,'FORBIDDEN','This action is not allowed for your role.');next();};
