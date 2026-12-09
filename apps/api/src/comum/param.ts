import { ApiParam } from '@nestjs/swagger';

/** Declara `{id}` (UUID) no OpenAPI: o Swagger não lê o @Param() de classes DTO. */
export const ApiParamId = () => ApiParam({ name: 'id', type: String, format: 'uuid' });
