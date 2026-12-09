import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CadastroDto {
  @ApiProperty({ minLength: 2, maxLength: 120, example: 'Acme Tecnologia' })
  @Transform(aparar)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nomeConta!: string;

  @ApiProperty({ format: 'email', maxLength: 254 })
  @Transform(aparar)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: 10, maxLength: 128, format: 'password' })
  @IsString()
  @MinLength(10, { message: 'A senha deve ter ao menos 10 caracteres.' })
  @MaxLength(128)
  senha!: string;
}

export class LoginDto {
  @ApiProperty({ format: 'email', maxLength: 254 })
  @Transform(aparar)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: 1, maxLength: 128, format: 'password' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  senha!: string;
}

// Classes só para documentação OpenAPI das respostas (o service devolve objetos simples).
export class UsuarioRespostaDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'email' }) email!: string;
}

export class ContaRespostaDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() nome!: string;
}

export class ResumoSessaoDto {
  @ApiProperty({ type: UsuarioRespostaDto }) usuario!: UsuarioRespostaDto;
  @ApiProperty({ type: ContaRespostaDto }) conta!: ContaRespostaDto;
}
