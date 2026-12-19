import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common'
import { Roles } from '../../common/decorators/roles.decorator'
import { CurrentUser, JwtPayload } from '../../common/decorators/current-user.decorator'
import { PrismaService } from '../../prisma/prisma.service'

@Controller('admin/grades')
export class GradesController {
  constructor(private prisma: PrismaService) {}

  private readonly VALID_JORNADAS        = ['MANANA', 'TARDE', 'UNICA']
  private readonly VALID_NIVELES         = ['PREESCOLAR', 'BASICA_PRIMARIA', 'BASICA_SECUNDARIA', 'MEDIA']

  /** Nivel educativo -> columna de schools que lo habilita/deshabilita para ese colegio. */
  private readonly NIVEL_TO_SCHOOL_FLAG: Record<string, 'level_preescolar_enabled' | 'level_primaria_enabled' | 'level_secundaria_enabled' | 'level_media_enabled'> = {
    PREESCOLAR:        'level_preescolar_enabled',
    BASICA_PRIMARIA:   'level_primaria_enabled',
    BASICA_SECUNDARIA: 'level_secundaria_enabled',
    MEDIA:             'level_media_enabled',
  }

  private readonly NIVEL_LABEL: Record<string, string> = {
    PREESCOLAR:        'Preescolar',
    BASICA_PRIMARIA:   'Básica Primaria',
    BASICA_SECUNDARIA: 'Básica Secundaria',
    MEDIA:             'Media',
  }

  private async assertNivelEnabled(schoolId: string, nivelEducativo: string) {
    const flag = this.NIVEL_TO_SCHOOL_FLAG[nivelEducativo]
    if (!flag) return
    const school = await this.prisma.schools.findUnique({ where: { id: schoolId }, select: { [flag]: true } })
    if (school && !(school as unknown as Record<string, boolean>)[flag]) {
      throw new BadRequestException(`Este colegio no tiene habilitado el nivel ${this.NIVEL_LABEL[nivelEducativo]}`)
    }
  }

  @Get()
  @Roles('RECTOR', 'SECRETARIO')
  async findAll(@CurrentUser() user: JwtPayload) {
    return this.prisma.grades.findMany({
      where: { school_id: user.school_id },
      orderBy: { level: 'asc' },
    })
  }

  @Post()
  @Roles('RECTOR', 'SECRETARIO')
  async create(
    @CurrentUser() user: JwtPayload,
    @Body() body: { name: string; level: number; jornada?: string; nivel_educativo?: string; single_section?: boolean },
  ) {
    if (!body.name) throw new BadRequestException('name is required')
    if (body.level === undefined || body.level === null) throw new BadRequestException('level is required')

    const jornada = body.jornada ?? 'UNICA'
    if (!this.VALID_JORNADAS.includes(jornada))
      throw new BadRequestException(`jornada must be one of: ${this.VALID_JORNADAS.join(', ')}`)

    const nivel_educativo = body.nivel_educativo ?? 'BASICA_PRIMARIA'
    if (!this.VALID_NIVELES.includes(nivel_educativo))
      throw new BadRequestException(`nivel_educativo must be one of: ${this.VALID_NIVELES.join(', ')}`)
    await this.assertNivelEnabled(user.school_id, nivel_educativo)

    try {
      return await this.prisma.grades.create({
        data: {
          school_id: user.school_id,
          name: body.name,
          level: body.level,
          jornada,
          nivel_educativo,
          single_section: body.single_section ?? false,
        },
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : ''
      if (msg.includes('Unique') || msg.includes('unique')) {
        throw new ConflictException('A grade with these details already exists')
      }
      throw error
    }
  }

  @Put(':id')
  @Roles('RECTOR', 'SECRETARIO')
  async update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() body: { name?: string; level?: number; jornada?: string; nivel_educativo?: string; single_section?: boolean },
  ) {
    const grade = await this.prisma.grades.findFirst({
      where: { id, school_id: user.school_id },
    })
    if (!grade) throw new NotFoundException('Grade not found')

    if (body.jornada !== undefined && !this.VALID_JORNADAS.includes(body.jornada))
      throw new BadRequestException(`jornada must be one of: ${this.VALID_JORNADAS.join(', ')}`)

    if (body.nivel_educativo !== undefined && !this.VALID_NIVELES.includes(body.nivel_educativo))
      throw new BadRequestException(`nivel_educativo must be one of: ${this.VALID_NIVELES.join(', ')}`)
    // Solo se exige que el nivel esté habilitado cuando realmente se está cambiando — dejar
    // un grado como está (aunque su nivel ya no esté habilitado) no debe bloquearse.
    if (body.nivel_educativo !== undefined && body.nivel_educativo !== grade.nivel_educativo) {
      await this.assertNivelEnabled(user.school_id, body.nivel_educativo)
    }

    if (body.single_section === true && !grade.single_section) {
      const counts = await this.prisma.sections.groupBy({
        by: ['academic_year_id'],
        where: { grade_id: id },
        _count: { id: true },
      })
      if (counts.some(c => c._count.id > 1)) {
        throw new ConflictException(
          'No se puede marcar como sección única: este grado ya tiene varias secciones creadas en algún año académico',
        )
      }
    }

    try {
      return await this.prisma.grades.update({
        where: { id },
        data: {
          name:            body.name            ?? grade.name,
          level:           body.level           ?? grade.level,
          jornada:         body.jornada         ?? grade.jornada,
          nivel_educativo: body.nivel_educativo ?? grade.nivel_educativo,
          single_section:  body.single_section  ?? grade.single_section,
        },
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : ''
      if (msg.includes('Unique') || msg.includes('unique')) {
        throw new ConflictException('A grade with these details already exists')
      }
      throw error
    }
  }

  @Delete(':id')
  @Roles('RECTOR', 'SECRETARIO')
  async remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    const grade = await this.prisma.grades.findFirst({
      where: { id, school_id: user.school_id },
    })
    if (!grade) throw new NotFoundException('Grade not found')

    await this.prisma.grades.delete({ where: { id } })
    return { success: true }
  }
}
