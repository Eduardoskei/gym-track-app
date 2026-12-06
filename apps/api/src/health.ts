import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
@Controller("health")
@ApiTags("Saúde")
export class HealthController {
  constructor(private readonly db: PrismaService) {}
  @Get()
  @ApiOperation({ summary: "Verificar disponibilidade da API" })
  @ApiResponse({ status: 200, description: "Retorna { status: 'ok' }." })
  health() {
    return { status: "ok" };
  }
  @Get("ready")
  @ApiOperation({ summary: "Verificar disponibilidade da API e do banco" })
  @ApiResponse({
    status: 200,
    description: "Retorna { status: 'ready' } quando o banco responde.",
  })
  @ApiResponse({ status: 503, description: "Banco de dados indisponível." })
  async ready() {
    try {
      await this.db.$queryRaw`SELECT 1`;
      return { status: "ready" };
    } catch {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "Banco indisponível",
      });
    }
  }
}
