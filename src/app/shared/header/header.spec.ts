import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '@auth0/auth0-angular';

import { Header } from './header';
import { CategoriaService } from '../../services/categoria.service';
import { ImportacionEnCursoService } from '../../services/importacion-en-curso.service';
import { signal } from '@angular/core';

describe('Header', () => {
  let component: Header;
  let fixture: ComponentFixture<Header>;
  let loginWithRedirect: jasmine.Spy;
  let logout: jasmine.Spy;
  const importacion = { paso: signal<string>('SUBIR'), nombreArchivo: signal('visa.pdf') };

  const configurarSesion = (autenticado: boolean, email: string | null) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Header],
      providers: [
        provideRouter([]),
        { provide: CategoriaService, useValue: { prestamosVisibles: signal(true), obtenerCategorias: () => of([]) } },
        { provide: ImportacionEnCursoService, useValue: importacion },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated$: of(autenticado),
            user$: of(email ? { email, sub: 'auth0|1' } : null),
            loginWithRedirect,
            logout,
          },
        },
      ],
    });

    fixture = TestBed.createComponent(Header);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(() => {
    loginWithRedirect = jasmine.createSpy('loginWithRedirect').and.returnValue(of(void 0));
    logout = jasmine.createSpy('logout').and.returnValue(of(void 0));
  });

  it('should create', () => {
    configurarSesion(false, null);

    expect(component).toBeTruthy();
  });

  it('muestra un acceso a la importación mientras sigue en curso', () => {
    importacion.paso.set('SUBIR');
    configurarSesion(true, 'a@b.cl');
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('.importacion-aviso')).toBeNull();

    importacion.paso.set('ANALIZANDO');
    fixture.detectChanges();
    expect(html.querySelector('.importacion-aviso')?.textContent).toContain('Analizando archivo');

    importacion.paso.set('REVISAR');
    fixture.detectChanges();
    expect(html.querySelector('.importacion-aviso')?.textContent).toContain('lista para revisar');
    importacion.paso.set('SUBIR');
  });

  it('ofrece iniciar sesión cuando no hay sesión', () => {
    configurarSesion(false, null);

    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Iniciar sesión');
    expect(texto).not.toContain('Cerrar sesión');
  });

  it('ofrece cerrar sesión y muestra el email cuando hay sesión', () => {
    configurarSesion(true, 'persona@correo.com');

    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Cerrar sesión');
    expect(texto).toContain('persona@correo.com');
  });

  it('el botón de login delega en Auth0 con redirección', () => {
    configurarSesion(false, null);

    component.login();

    expect(loginWithRedirect).toHaveBeenCalled();
  });

  it('el botón de logout vuelve al origen de la app', () => {
    configurarSesion(true, 'persona@correo.com');

    component.logout();

    expect(logout).toHaveBeenCalledWith({
      logoutParams: { returnTo: window.location.origin },
    });
  });

  it('enlaza a la vista de comercios', () => {
    configurarSesion(false, null);
    Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((button) => button.textContent?.includes('Administrar'))?.click();
    fixture.detectChanges();

    const enlaces = Array.from(
      fixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>,
    ).map((enlace) => enlace.getAttribute('href'));

    expect(enlaces).toContain('/comercios');
  });

  it('el título es un enlace al inicio', () => {
    configurarSesion(false, null);

    const logo = fixture.nativeElement.querySelector('a.logo') as HTMLAnchorElement;

    expect(logo).toBeTruthy();
    expect(logo.textContent).toContain('Finanzas App');
    expect(logo.getAttribute('href')).toBe('/inicio');
  });

  it('el enlace al inicio cierra el menú desplegable', () => {
    configurarSesion(false, null);
    component.menuOpen.set(true);

    (fixture.nativeElement.querySelector('a.logo') as HTMLAnchorElement).click();

    expect(component.menuOpen()).toBeFalse();
  });
});
