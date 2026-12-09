import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CadastroDto {
  @Transform(aparar)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nomeConta!: string;

  @Transform(aparar)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(10, { message: 'A senha deve ter ao menos 10 caracteres.' })
  @MaxLength(128)
  senha!: string;
}

export class LoginDto {
  @Transform(aparar)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  senha!: string;
}
