import {ApiError} from '../utils/errors.js';
export const parse=(schema,value)=>{const result=schema.safeParse(value);if(!result.success)throw new ApiError(422,'VALIDATION_ERROR','Request validation failed.',result.error.issues.map(i=>({field:i.path.join('.'),message:i.message})));return result.data;};
export const validate=schema=>(req,res,next)=>{req.input=parse(schema,req.body);next();};
