import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  ConflictException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { IsEmail, IsString, MinLength } from "class-validator";
import { createHash, randomBytes } from "node:crypto";
import * as bcrypt from "bcrypt";
import type { Request, Response } from "express";
import { PrismaService } from "./prisma.service";
import { AuthRequest, JwtAuthGuard } from "./security";

class LoginDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(8) password!: string;
}
class RegisterDto extends LoginDto {
  @IsString() @MinLength(1) displayName!: string;
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/auth",
  maxAge: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30) * 86400000,
});

@Injectable()
export class AuthService {
  constructor(
    private readonly db: PrismaService,
    private readonly jwt: JwtService,
  ) {}
  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    if (await this.db.user.findUnique({ where: { email } }))
      throw new ConflictException({
        code: "EMAIL_IN_USE",
        message: "E-mail já cadastrado",
      });
    const user = await this.db.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(dto.password, 12),
        profile: { create: { displayName: dto.displayName.trim() } },
      },
      select: { id: true, email: true },
    });
    return this.issue(user);
  }
  async login(dto: LoginDto) {
    const user = await this.db.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash)))
      throw new UnauthorizedException({
        code: "INVALID_CREDENTIALS",
        message: "E-mail ou senha incorretos",
      });
    return this.issue({ id: user.id, email: user.email });
  }
  private async issue(user: { id: string; email: string }) {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email },
      {
        secret: process.env.JWT_ACCESS_SECRET,
        expiresIn: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900),
      },
    );
    const refreshToken = randomBytes(48).toString("base64url");
    await this.db.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: digest(refreshToken),
        expiresAt: new Date(
          Date.now() +
            Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30) * 86400000,
        ),
      },
    });
    return { accessToken, refreshToken, user };
  }
  async refresh(token: string) {
    const record = token
      ? await this.db.refreshToken.findUnique({
          where: { tokenHash: digest(token) },
          include: { user: true },
        })
      : null;
    if (!record || record.revokedAt || record.expiresAt <= new Date())
      throw new UnauthorizedException();
    const refreshToken = randomBytes(48).toString("base64url");
    const accessToken = await this.jwt.signAsync(
      { sub: record.userId, email: record.user.email },
      {
        secret: process.env.JWT_ACCESS_SECRET,
        expiresIn: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900),
      },
    );
    await this.db.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: {
          id: record.id,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { revokedAt: new Date() },
      });
      if (!revoked.count) throw new UnauthorizedException();
      await tx.refreshToken.create({
        data: {
          userId: record.userId,
          tokenHash: digest(refreshToken),
          expiresAt: new Date(
            Date.now() +
              Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30) * 86400000,
          ),
        },
      });
    });
    return { accessToken, refreshToken };
  }
}
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly db: PrismaService,
  ) {}
  @Post("register") async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const out = await this.auth.register(dto);
    res.cookie("refreshToken", out.refreshToken, cookieOptions());
    return { accessToken: out.accessToken, user: out.user };
  }
  @Post("login") @HttpCode(200) async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const out = await this.auth.login(dto);
    res.cookie("refreshToken", out.refreshToken, cookieOptions());
    return { accessToken: out.accessToken, user: out.user };
  }
  @Post("refresh") @HttpCode(200) async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const out = await this.auth.refresh((req as any).cookies?.refreshToken);
    res.cookie("refreshToken", out.refreshToken, cookieOptions());
    return { accessToken: out.accessToken };
  }
  @Post("logout") @HttpCode(204) async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = (req as any).cookies?.refreshToken;
    if (token)
      await this.db.refreshToken.updateMany({
        where: { tokenHash: digest(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    res.clearCookie("refreshToken", { path: "/auth" });
  }
  @Get("me") @UseGuards(JwtAuthGuard) async me(@Req() req: AuthRequest) {
    return this.db.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, email: true, createdAt: true, profile: true },
    });
  }
  @Post("forgot-password") @HttpCode(202) forgot() {
    return {
      message:
        "Se o e-mail estiver cadastrado, enviaremos instruções de recuperação.",
    };
  }
  @Post("reset-password") @HttpCode(501) reset() {
    return {
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
      message: "Recuperação de senha requer configuração de envio de e-mail.",
    };
  }
  @Post("verify-email") @HttpCode(501) verify() {
    return {
      code: "EMAIL_VERIFICATION_DEFERRED",
      message: "Confirmação de e-mail está adiada.",
    };
  }
  @Post("resend-verification") @HttpCode(501) resend() {
    return {
      code: "EMAIL_VERIFICATION_DEFERRED",
      message: "Confirmação de e-mail está adiada.",
    };
  }
}
