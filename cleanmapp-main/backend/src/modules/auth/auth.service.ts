import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import * as authRepository from './auth.repository';
import * as emailService from '../../services/email.service';
import { Usuario } from '../../shared/types';

const SALT_ROUNDS  = 10;
const MAX_INTENTOS = 5;
const secret    = () => process.env.JWT_SECRET || 'dev_secret_change_in_production';
const expiresIn = process.env.JWT_EXPIRES_IN   || '7d';

export async function registrar(
    nombre: string,
    email: string,
    password: string
): Promise<{ mensaje: string }> {
    const existente = await authRepository.findByEmail(email);
    if (existente) throw Object.assign(new Error('El correo ya está registrado.'), { status: 409 });

    const hash = await bcrypt.hash(password, SALT_ROUNDS);
    await authRepository.createUsuario(nombre, email, hash, 'Ciudadano');

    const codigo = String(Math.floor(100000 + Math.random() * 900000));
    await authRepository.guardarToken(email, codigo, 'registro', 60);
    await emailService.enviarCodigoVerificacion(email, nombre, codigo);

    return { mensaje: 'Código de verificación enviado al correo' };
}

export async function verificarEmail(
    email: string,
    codigo: string
): Promise<{ mensaje: string }> {
    const valido = await authRepository.verificarToken(email, codigo, 'registro');
    if (!valido) throw Object.assign(new Error('Código incorrecto o expirado.'), { status: 400 });

    await authRepository.marcarVerificado(email);
    return { mensaje: 'Cuenta creada exitosamente' };
}

export async function login(
    email: string,
    password: string,
    plataforma: 'web' | 'movil'
): Promise<{ token: string; usuario: Omit<Usuario, 'password'> }> {
    const intentos = await authRepository.contarIntentosRecientes(email);
    if (intentos >= MAX_INTENTOS) {
        throw Object.assign(
            new Error('Cuenta bloqueada temporalmente. Intente nuevamente en 15 minutos.'),
            { status: 429 }
        );
    }

    const usuario = await authRepository.findByEmail(email);
    if (!usuario) {
        await authRepository.registrarIntento(email);
        throw Object.assign(new Error('Credenciales inválidas.'), { status: 401 });
    }

    const passwordValida = await bcrypt.compare(password, usuario.password!);
    if (!passwordValida) {
        await authRepository.registrarIntento(email);
        throw Object.assign(new Error('Credenciales inválidas.'), { status: 401 });
    }

    // solo admin en web, solo ciudadano en móvil
    if (usuario.rol === 'Administrador' && plataforma !== 'web') {
        throw Object.assign(
            new Error('Los administradores solo pueden acceder desde la plataforma web.'),
            { status: 403, accion: 'acceso_denegado' }
        );
    }
    if (usuario.rol === 'Ciudadano' && plataforma !== 'movil') {
        throw Object.assign(
            new Error('Para reportar incidentes, descarga nuestra aplicación móvil.'),
            { status: 403, accion: 'redirigir_descarga' }
        );
    }

    await authRepository.limpiarIntentos(email);

    const token = jwt.sign({ id: usuario.id, rol: usuario.rol }, secret(), { expiresIn } as any);
    const { password: _, ...usuarioSinPassword } = usuario;

    // no bloqueante — si falla el email, el login igual funciona
    emailService.enviarConfirmacionLogin(email, usuario.nombre, usuario.rol).catch(
        err => console.error('[Email]', err.message)
    );

    return { token, usuario: usuarioSinPassword };
}

export async function solicitarRecuperacion(email: string): Promise<{ mensaje: string }> {
    const usuario = await authRepository.findByEmail(email);

    if (usuario) {
        const token = crypto.randomUUID();
        await authRepository.guardarToken(email, token, 'recuperacion', 60);
        await emailService.enviarEnlaceRecuperacion(email, usuario.nombre, token);
    }
    // siempre la misma respuesta para no revelar si el correo existe
    return { mensaje: 'Si el correo existe, recibirás un enlace de recuperación.' };
}

export async function verificarTokenReset(token: string): Promise<{ email: string }> {
    const resultado = await authRepository.buscarTokenRecuperacion(token);
    if (!resultado) throw Object.assign(new Error('Enlace inválido o expirado.'), { status: 400 });
    return resultado;
}

export async function restablecerPassword(token: string, nuevaPassword: string): Promise<{ mensaje: string }> {
    const { email } = await verificarTokenReset(token);
    const hash = await bcrypt.hash(nuevaPassword, SALT_ROUNDS);
    await authRepository.updatePassword(email, hash);
    await authRepository.verificarToken(email, token, 'recuperacion');
    return { mensaje: 'Contraseña restablecida' };
}
