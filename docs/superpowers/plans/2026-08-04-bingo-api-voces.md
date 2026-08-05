# API de voces (`bingo-api`) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cualquiera pueda enviar su voz grabada para que, previa revisión manual, aparezca en el selector de voces de todos los usuarios del bingo.

**Architecture:** Un Laravel nuevo en `~/code/bingo-api`, expuesto en `api.bingoo.app`, que recibe el ZIP de una voz, lo deja pendiente en un bucket privado, ofrece un panel para escucharlo y aprobarlo, y al aprobar lo publica en el bucket público que la SPA ya consume. La SPA deja de tener la lista de voces fija en el código y la pide a la API, conservando las cinco actuales como respaldo cuando la API no responde.

**Tech Stack:** Laravel 13, PHP 8.4, Pest 4, Pint, Flysystem S3 (MinIO en `storage.freshwork.dev`), MariaDB, Resend para correo, FrankenPHP en Docker. Lado SPA: Vue 3 + TypeScript (repo `bingo`, ya existente).

## Global Constraints

- **Dos repos.** Las tareas 1 a 7 se hacen en `~/code/bingo-api` (nuevo). Las tareas 8 y 9 se hacen en `/Users/gonza/code/bingo` (existente, rama nueva). Ninguna tarea toca los dos.
- Los archivos de audio dentro del ZIP se llaman `N.webm` con `N` de 1 a 75, sin ceros a la izquierda. Ese formato ya está en uso en producción y **no puede cambiar**.
- Los clips son `audio/webm`. Un pack solo es válido con los 75 completos.
- **El correo de quien envía nunca sale por la API pública.** Solo se usa para avisarle el resultado de la revisión.
- Las cinco voces que trae la app (`cristian`, `camila`, `catalina`, `josefin`, `esperanza`) siguen fijas en el código de la SPA: son el piso mínimo para que el juego suene sin red. Ningún pack enviado puede usar esos slugs.
- Bucket público existente: `bingo` en `https://storage.freshwork.dev`, con los packs en `<slug>/N.webm`. Bucket privado nuevo para los envíos crudos: `bingo-submissions`.
- Versión de los términos vigente: `TERMS_VERSION = '1'`.
- UI y correos en español de Chile, sin voseo.
- Commits en Conventional Commits, subject en minúscula e imperativo, en español.
- En `bingo-api` el formateo lo define Pint: `vendor/bin/pint` tiene que quedar limpio antes de cada commit.

---

### Task 1: Esqueleto del proyecto Laravel

**Files:**
- Create: todo `~/code/bingo-api/` (proyecto Laravel nuevo)
- Create: `~/code/bingo-api/config/bingo.php`
- Modify: `~/code/bingo-api/config/filesystems.php`
- Modify: `~/code/bingo-api/phpunit.xml`
- Modify: `~/code/bingo-api/.env.example`

**Interfaces:**
- Consumes: nada.
- Produces:
  - Disco `voices_public` — bucket `bingo`, visibilidad pública, URL base `https://storage.freshwork.dev/bingo`
  - Disco `voices_private` — bucket `bingo-submissions`, privado
  - `config('bingo.terms_version')` → `'1'`
  - `config('bingo.builtin_slugs')` → `['cristian','camila','catalina','josefin','esperanza']`
  - `config('bingo.admin_password')` → desde `ADMIN_PASSWORD`
  - `config('bingo.public_base_url')` → `https://storage.freshwork.dev/bingo`

- [ ] **Step 1: Crear el proyecto**

```bash
cd ~/code
composer create-project laravel/laravel bingo-api
cd bingo-api
composer require league/flysystem-aws-s3-v3 resend/resend-php
composer require --dev pestphp/pest pestphp/pest-plugin-laravel laravel/pint
php artisan pest:install
```

Si `pest:install` pregunta algo, acepta los defaults. Verifica que quede `tests/Pest.php`.

- [ ] **Step 2: Configurar los discos**

En `config/filesystems.php`, dentro de `'disks'`, agrega:

```php
'voices_public' => [
    'driver' => 's3',
    'key' => env('AWS_ACCESS_KEY_ID'),
    'secret' => env('AWS_SECRET_ACCESS_KEY'),
    'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    'bucket' => env('AWS_BUCKET', 'bingo'),
    'endpoint' => env('AWS_ENDPOINT', 'https://storage.freshwork.dev'),
    'use_path_style_endpoint' => true,
    'visibility' => 'public',
    'throw' => true,
],

'voices_private' => [
    'driver' => 's3',
    'key' => env('AWS_ACCESS_KEY_ID'),
    'secret' => env('AWS_SECRET_ACCESS_KEY'),
    'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    'bucket' => env('AWS_SUBMISSIONS_BUCKET', 'bingo-submissions'),
    'endpoint' => env('AWS_ENDPOINT', 'https://storage.freshwork.dev'),
    'use_path_style_endpoint' => true,
    'throw' => true,
],
```

`use_path_style_endpoint` es obligatorio: MinIO sirve los buckets como path (`/bingo/...`), no como subdominio.

- [ ] **Step 3: Crear `config/bingo.php`**

```php
<?php

return [
    // Versión del texto de términos vigente. Se guarda con cada envío para saber
    // bajo qué texto se aceptó; cambiarla no invalida las aceptaciones viejas.
    'terms_version' => env('BINGO_TERMS_VERSION', '1'),

    // Voces que vienen fijas en la SPA. Ningún pack enviado puede pisar estos slugs.
    'builtin_slugs' => ['cristian', 'camila', 'catalina', 'josefin', 'esperanza'],

    'public_base_url' => env('BINGO_PUBLIC_BASE_URL', 'https://storage.freshwork.dev/bingo'),

    'admin_password' => env('ADMIN_PASSWORD'),

    // Límites del ZIP que se acepta.
    'max_zip_bytes' => 20 * 1024 * 1024,
    'max_clip_bytes' => 1024 * 1024,
];
```

- [ ] **Step 4: Configurar el entorno de tests**

En `phpunit.xml`, dentro de `<php>`, asegúrate de tener:

```xml
<env name="DB_CONNECTION" value="sqlite"/>
<env name="DB_DATABASE" value=":memory:"/>
<env name="CACHE_STORE" value="array"/>
<env name="MAIL_MAILER" value="array"/>
<env name="QUEUE_CONNECTION" value="sync"/>
<env name="ADMIN_PASSWORD" value="test-password"/>
```

- [ ] **Step 5: Documentar el entorno en `.env.example`**

Agrega, con comentarios:

```
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_DEFAULT_REGION=us-east-1
AWS_ENDPOINT=https://storage.freshwork.dev
AWS_BUCKET=bingo
AWS_SUBMISSIONS_BUCKET=bingo-submissions

BINGO_TERMS_VERSION=1
BINGO_PUBLIC_BASE_URL=https://storage.freshwork.dev/bingo

# Contraseña del panel de revisión en /admin
ADMIN_PASSWORD=

RESEND_API_KEY=
MAIL_MAILER=resend
MAIL_FROM_ADDRESS=bingo@bingoo.app
MAIL_FROM_NAME=Bingoo
```

- [ ] **Step 6: Verificar que todo corre**

Run: `vendor/bin/pest && vendor/bin/pint --test`
Expected: los tests de ejemplo pasan y Pint no reporta cambios pendientes. Si Pint reporta, corre `vendor/bin/pint` y vuelve a verificar.

- [ ] **Step 7: Commit inicial**

```bash
cd ~/code/bingo-api
git init -b main
git add -A
git commit -m "chore: inicializar laravel con pest, pint y discos s3"
```

---

### Task 2: Modelo del pack y validación del ZIP

**Files:**
- Create: `~/code/bingo-api/database/migrations/XXXX_create_voice_packs_table.php`
- Create: `~/code/bingo-api/app/Models/VoicePack.php`
- Create: `~/code/bingo-api/database/factories/VoicePackFactory.php`
- Create: `~/code/bingo-api/app/Services/VoiceArchive.php`
- Test: `~/code/bingo-api/tests/Unit/VoiceArchiveTest.php`
- Test: `~/code/bingo-api/tests/Feature/VoicePackModelTest.php`

**Interfaces:**
- Consumes: `config('bingo.*')` (Task 1).
- Produces:
  - `VoicePack` con columnas: `id`, `slug`, `name`, `email`, `status`, `submission_path`, `terms_version`, `terms_accepted_at`, `ip`, `reviewed_at`, `rejection_reason`, timestamps
  - `VoicePack::STATUS_PENDING|STATUS_APPROVED|STATUS_REJECTED` (`'pending'`, `'approved'`, `'rejected'`)
  - `VoicePack::scopeApproved()`
  - `VoicePack::baseUrl(): string` → `config('bingo.public_base_url').'/'.$slug`
  - `VoicePack::makeSlug(string $name): string` — slug único, nunca uno de `builtin_slugs`
  - `VoiceArchive::TOTAL = 75`
  - `VoiceArchive::validate(string $absolutePath): array` — devuelve `['ok' => bool, 'missing' => int[], 'error' => ?string]`
  - `VoiceArchive::extractTo(string $absolutePath, callable $write): void` — llama `$write(int $number, string $contents)` por cada clip

- [ ] **Step 1: Escribir los tests que fallan**

`tests/Unit/VoiceArchiveTest.php`:

```php
<?php

use App\Services\VoiceArchive;

function makeZip(array $entries): string
{
    $path = tempnam(sys_get_temp_dir(), 'zip').'.zip';
    $zip = new ZipArchive();
    $zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE);
    foreach ($entries as $name => $contents) {
        $zip->addFromString($name, $contents);
    }
    $zip->close();

    return $path;
}

function fullEntries(): array
{
    $entries = [];
    for ($n = 1; $n <= VoiceArchive::TOTAL; $n++) {
        $entries["{$n}.webm"] = "audio-{$n}";
    }

    return $entries;
}

it('acepta un zip con los 75 clips', function () {
    $result = VoiceArchive::validate(makeZip(fullEntries()));

    expect($result['ok'])->toBeTrue()
        ->and($result['missing'])->toBe([])
        ->and($result['error'])->toBeNull();
});

it('reporta los números faltantes', function () {
    $entries = fullEntries();
    unset($entries['3.webm'], $entries['47.webm']);

    $result = VoiceArchive::validate(makeZip($entries));

    expect($result['ok'])->toBeFalse()
        ->and($result['missing'])->toBe([3, 47]);
});

it('acepta un zip con los archivos dentro de una carpeta', function () {
    $entries = [];
    foreach (fullEntries() as $name => $contents) {
        $entries["mi-voz/{$name}"] = $contents;
    }

    expect(VoiceArchive::validate(makeZip($entries))['ok'])->toBeTrue();
});

it('ignora los metadatos de macos', function () {
    $entries = fullEntries();
    $entries['__MACOSX/._1.webm'] = 'basura';
    $entries['.DS_Store'] = 'basura';

    expect(VoiceArchive::validate(makeZip($entries))['ok'])->toBeTrue();
});

it('ignora numeros fuera del rango', function () {
    $entries = fullEntries();
    $entries['0.webm'] = 'x';
    $entries['76.webm'] = 'x';

    expect(VoiceArchive::validate(makeZip($entries))['ok'])->toBeTrue();
});

it('rechaza un archivo que no es zip', function () {
    $path = tempnam(sys_get_temp_dir(), 'noZip');
    file_put_contents($path, 'esto no es un zip');

    $result = VoiceArchive::validate($path);

    expect($result['ok'])->toBeFalse()
        ->and($result['error'])->not->toBeNull();
});

it('rechaza un clip que excede el tamaño máximo', function () {
    config()->set('bingo.max_clip_bytes', 10);
    $entries = fullEntries();
    $entries['5.webm'] = str_repeat('a', 100);

    $result = VoiceArchive::validate(makeZip($entries));

    expect($result['ok'])->toBeFalse()
        ->and($result['error'])->toContain('5');
});

it('extrae los 75 clips con su número', function () {
    $seen = [];
    VoiceArchive::extractTo(makeZip(fullEntries()), function (int $n, string $contents) use (&$seen) {
        $seen[$n] = $contents;
    });

    expect($seen)->toHaveCount(75)
        ->and($seen[1])->toBe('audio-1')
        ->and($seen[75])->toBe('audio-75');
});
```

`tests/Feature/VoicePackModelTest.php`:

```php
<?php

use App\Models\VoicePack;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('genera un slug a partir del nombre', function () {
    expect(VoicePack::makeSlug('Tía Marta'))->toBe('tia-marta');
});

it('nunca genera un slug que pise una voz de la app', function () {
    expect(VoicePack::makeSlug('Cristian'))->not->toBe('cristian');
});

it('evita colisiones con slugs ya usados', function () {
    VoicePack::factory()->create(['slug' => 'tia-marta']);

    expect(VoicePack::makeSlug('Tía Marta'))->not->toBe('tia-marta');
});

it('arma la url pública del pack', function () {
    $pack = VoicePack::factory()->create(['slug' => 'tia-marta']);

    expect($pack->baseUrl())->toBe('https://storage.freshwork.dev/bingo/tia-marta');
});

it('el scope approved solo trae los aprobados', function () {
    VoicePack::factory()->create(['status' => VoicePack::STATUS_PENDING]);
    VoicePack::factory()->create(['status' => VoicePack::STATUS_REJECTED]);
    $aprobado = VoicePack::factory()->create(['status' => VoicePack::STATUS_APPROVED]);

    expect(VoicePack::approved()->pluck('id')->all())->toBe([$aprobado->id]);
});
```

- [ ] **Step 2: Correr los tests para verificar que fallan**

Run: `vendor/bin/pest tests/Unit/VoiceArchiveTest.php tests/Feature/VoicePackModelTest.php`
Expected: FAIL — no existen `App\Services\VoiceArchive` ni `App\Models\VoicePack`.

- [ ] **Step 3: Crear la migración**

```php
Schema::create('voice_packs', function (Blueprint $table) {
    $table->id();
    $table->string('slug')->unique();
    $table->string('name');
    $table->string('email');
    $table->string('status')->default('pending')->index();
    $table->string('submission_path');
    $table->string('terms_version');
    $table->timestamp('terms_accepted_at');
    $table->string('ip', 45);
    $table->timestamp('reviewed_at')->nullable();
    $table->text('rejection_reason')->nullable();
    $table->timestamps();
});
```

`ip` con largo 45 porque una IPv6 en texto llega a 45 caracteres.

- [ ] **Step 4: Implementar `VoicePack`**

Constantes de estado, `$fillable` con todas las columnas salvo `id`, casts de `terms_accepted_at` y `reviewed_at` a `datetime`, `scopeApproved`, y:

```php
public function baseUrl(): string
{
    return rtrim(config('bingo.public_base_url'), '/').'/'.$this->slug;
}

// El slug es la carpeta pública del pack, así que no puede pisar una de las
// voces que la app trae fijas ni la de otro pack ya enviado.
public static function makeSlug(string $name): string
{
    $base = Str::slug($name) ?: 'voz';
    $slug = $base;
    $i = 2;

    while (
        in_array($slug, config('bingo.builtin_slugs'), true)
        || static::where('slug', $slug)->exists()
    ) {
        $slug = "{$base}-{$i}";
        $i++;
    }

    return $slug;
}
```

- [ ] **Step 5: Crear la factory**

`VoicePackFactory` con valores por defecto coherentes: `slug` único vía `Str::slug($name).'-'.fake()->unique()->numberBetween(1, 99999)`, `name` de `fake()->firstName()`, `email` de `fake()->safeEmail()`, `status` `pending`, `submission_path` `'submissions/'.fake()->uuid().'.zip'`, `terms_version` `'1'`, `terms_accepted_at` `now()`, `ip` `fake()->ipv4()`.

- [ ] **Step 6: Implementar `VoiceArchive`**

```php
<?php

namespace App\Services;

use ZipArchive;

class VoiceArchive
{
    public const TOTAL = 75;

    /**
     * @return array{ok: bool, missing: int[], error: ?string}
     */
    public static function validate(string $absolutePath): array
    {
        $zip = new ZipArchive();
        if ($zip->open($absolutePath) !== true) {
            return ['ok' => false, 'missing' => [], 'error' => 'El archivo no es un ZIP válido.'];
        }

        $maxClip = config('bingo.max_clip_bytes');
        $found = [];

        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stat = $zip->statIndex($i);
            $number = static::numberFor($stat['name']);
            if ($number === null) {
                continue;
            }
            if ($stat['size'] > $maxClip) {
                $zip->close();

                return ['ok' => false, 'missing' => [], 'error' => "El audio {$number} pesa más de lo permitido."];
            }
            $found[$number] = true;
        }
        $zip->close();

        $missing = [];
        for ($n = 1; $n <= static::TOTAL; $n++) {
            if (! isset($found[$n])) {
                $missing[] = $n;
            }
        }

        return ['ok' => $missing === [], 'missing' => $missing, 'error' => null];
    }

    public static function extractTo(string $absolutePath, callable $write): void
    {
        $zip = new ZipArchive();
        if ($zip->open($absolutePath) !== true) {
            throw new \RuntimeException('El archivo no es un ZIP válido.');
        }

        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stat = $zip->statIndex($i);
            $number = static::numberFor($stat['name']);
            if ($number === null) {
                continue;
            }
            $write($number, $zip->getFromIndex($i));
        }

        $zip->close();
    }

    // Se acepta que los archivos vengan dentro de una carpeta porque mucha gente
    // comprime el directorio y no su contenido. Los metadatos de macOS
    // (__MACOSX/._N.webm) empiezan con "._" y se descartan.
    private static function numberFor(string $entryName): ?int
    {
        $base = basename($entryName);
        if (str_starts_with($base, '._')) {
            return null;
        }
        if (! preg_match('/^(\d+)\.webm$/i', $base, $m)) {
            return null;
        }
        $n = (int) $m[1];

        return ($n >= 1 && $n <= static::TOTAL) ? $n : null;
    }
}
```

- [ ] **Step 7: Correr los tests para verificar que pasan**

Run: `vendor/bin/pest tests/Unit/VoiceArchiveTest.php tests/Feature/VoicePackModelTest.php`
Expected: PASS, 13 tests.

- [ ] **Step 8: Commit**

```bash
vendor/bin/pint
git add -A
git commit -m "feat(voces): agregar modelo de pack y validación del zip"
```

---

### Task 3: Endpoint de envío

**Files:**
- Create: `~/code/bingo-api/app/Http/Requests/StoreVoicePackRequest.php`
- Create: `~/code/bingo-api/app/Http/Controllers/VoicePackController.php`
- Modify: `~/code/bingo-api/routes/api.php`
- Modify: `~/code/bingo-api/bootstrap/app.php` (habilitar rutas API si no están)
- Create: `~/code/bingo-api/config/cors.php` (si no existe: `php artisan config:publish cors`)
- Test: `~/code/bingo-api/tests/Feature/SubmitVoicePackTest.php`

**Interfaces:**
- Consumes: `VoicePack`, `VoiceArchive` (Task 2).
- Produces: `POST /api/voice-packs` → 201 con `{ "data": { "id": int, "name": string, "status": "pending" } }`

**Reglas de validación:**
- `name`: requerido, string, entre 2 y 40 caracteres
- `email`: requerido, email válido, máximo 120 caracteres
- `terms_accepted`: requerido, tiene que ser `true` (`accepted`)
- `zip`: requerido, archivo, máximo `config('bingo.max_zip_bytes')`, y tiene que pasar `VoiceArchive::validate`
- Rate limit: 3 por hora por IP

- [ ] **Step 1: Escribir los tests que fallan**

`tests/Feature/SubmitVoicePackTest.php`:

```php
<?php

use App\Models\VoicePack;
use App\Services\VoiceArchive;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

// El limitador guarda su cuenta en el caché, y `phpunit.xml` fija CACHE_STORE=array,
// así que cada test arranca con el contador en cero sin necesidad de limpiarlo.
beforeEach(function () {
    Storage::fake('voices_private');
});

function zipFile(array $entries): UploadedFile
{
    $path = tempnam(sys_get_temp_dir(), 'zip').'.zip';
    $zip = new ZipArchive();
    $zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE);
    foreach ($entries as $name => $contents) {
        $zip->addFromString($name, $contents);
    }
    $zip->close();

    return new UploadedFile($path, 'voz.zip', 'application/zip', null, true);
}

function fullZip(): UploadedFile
{
    $entries = [];
    for ($n = 1; $n <= VoiceArchive::TOTAL; $n++) {
        $entries["{$n}.webm"] = "audio-{$n}";
    }

    return zipFile($entries);
}

function payload(array $overrides = []): array
{
    return array_merge([
        'name' => 'Tía Marta',
        'email' => 'tia@example.com',
        'terms_accepted' => '1',
        'zip' => fullZip(),
    ], $overrides);
}

it('acepta un envío válido y lo deja pendiente', function () {
    $response = $this->post('/api/voice-packs', payload());

    $response->assertCreated()
        ->assertJsonPath('data.status', 'pending')
        ->assertJsonPath('data.name', 'Tía Marta');

    $pack = VoicePack::sole();
    expect($pack->status)->toBe(VoicePack::STATUS_PENDING)
        ->and($pack->slug)->toBe('tia-marta')
        ->and($pack->email)->toBe('tia@example.com')
        ->and($pack->terms_version)->toBe('1')
        ->and($pack->terms_accepted_at)->not->toBeNull()
        ->and($pack->ip)->not->toBeEmpty();

    Storage::disk('voices_private')->assertExists($pack->submission_path);
});

it('no expone el correo en la respuesta', function () {
    $response = $this->post('/api/voice-packs', payload());

    expect($response->json())->not->toContain('tia@example.com');
    $response->assertJsonMissing(['email' => 'tia@example.com']);
});

it('rechaza un zip incompleto informando los faltantes', function () {
    $entries = [];
    for ($n = 1; $n <= 70; $n++) {
        $entries["{$n}.webm"] = 'x';
    }

    $response = $this->post('/api/voice-packs', payload(['zip' => zipFile($entries)]));

    $response->assertStatus(422)->assertJsonValidationErrors('zip');
    expect(VoicePack::count())->toBe(0);
    expect(Storage::disk('voices_private')->allFiles())->toBe([]);
});

it('exige aceptar los términos', function () {
    $this->post('/api/voice-packs', payload(['terms_accepted' => '0']))
        ->assertStatus(422)
        ->assertJsonValidationErrors('terms_accepted');

    expect(VoicePack::count())->toBe(0);
});

it('exige nombre y correo válidos', function () {
    $this->post('/api/voice-packs', payload(['name' => '']))
        ->assertJsonValidationErrors('name');

    $this->post('/api/voice-packs', payload(['email' => 'no-es-un-correo']))
        ->assertJsonValidationErrors('email');
});

it('corta después de tres envíos por hora desde la misma ip', function () {
    foreach (range(1, 3) as $i) {
        $this->post('/api/voice-packs', payload())->assertCreated();
    }

    $this->post('/api/voice-packs', payload())->assertStatus(429);

    expect(VoicePack::count())->toBe(3);
});

it('no permite que un envío pise el slug de una voz de la app', function () {
    $this->post('/api/voice-packs', payload(['name' => 'Cristian']))->assertCreated();

    expect(VoicePack::sole()->slug)->not->toBe('cristian');
});
```

- [ ] **Step 2: Correr los tests para verificar que fallan**

Run: `vendor/bin/pest tests/Feature/SubmitVoicePackTest.php`
Expected: FAIL — la ruta `/api/voice-packs` no existe (404).

- [ ] **Step 3: Habilitar las rutas API**

Si `routes/api.php` no existe, córrelo: `php artisan install:api --without-migration-prompt`. Verifica que `bootstrap/app.php` tenga `api: __DIR__.'/../routes/api.php'` en `withRouting`.

- [ ] **Step 4: Implementar `StoreVoicePackRequest`**

Reglas según lo especificado arriba. La validación del contenido del ZIP va en `withValidator` / `after`, para poder devolver el mensaje con los faltantes:

```php
public function rules(): array
{
    return [
        'name' => ['required', 'string', 'min:2', 'max:40'],
        'email' => ['required', 'email:rfc', 'max:120'],
        'terms_accepted' => ['required', 'accepted'],
        'zip' => ['required', 'file', 'max:'.(int) (config('bingo.max_zip_bytes') / 1024)],
    ];
}

public function after(): array
{
    return [
        function (Validator $validator) {
            if ($validator->errors()->has('zip') || ! $this->hasFile('zip')) {
                return;
            }

            $result = VoiceArchive::validate($this->file('zip')->getRealPath());
            if ($result['ok']) {
                return;
            }

            $validator->errors()->add('zip', $this->zipMessage($result));
        },
    ];
}
```

`zipMessage` devuelve: el `error` si viene, o si faltan los 75 `'Ese ZIP no tiene ningún audio del bingo.'`, o si no `'Al ZIP le faltan los números: '` con los primeros 10 y `' y N más'` cuando hay más de 10. Mismo criterio que la SPA.

Mensajes de validación en español, vía `messages()`.

- [ ] **Step 5: Implementar el controlador y la ruta**

```php
public function store(StoreVoicePackRequest $request): JsonResponse
{
    $path = $request->file('zip')->store('submissions', 'voices_private');

    $pack = VoicePack::create([
        'slug' => VoicePack::makeSlug($request->string('name')->toString()),
        'name' => $request->string('name')->toString(),
        'email' => $request->string('email')->toString(),
        'status' => VoicePack::STATUS_PENDING,
        'submission_path' => $path,
        'terms_version' => config('bingo.terms_version'),
        'terms_accepted_at' => now(),
        'ip' => $request->ip(),
    ]);

    return response()->json([
        'data' => ['id' => $pack->id, 'name' => $pack->name, 'status' => $pack->status],
    ], 201);
}
```

En `routes/api.php`:

```php
Route::post('/voice-packs', [VoicePackController::class, 'store'])
    ->middleware('throttle:voice-packs');
```

Y en `bootstrap/app.php` (o un `AppServiceProvider::boot`), define el limitador:

```php
RateLimiter::for('voice-packs', fn (Request $request) => Limit::perHour(3)->by($request->ip()));
```

- [ ] **Step 6: Configurar CORS**

`php artisan config:publish cors` y en `config/cors.php` deja `'paths' => ['api/*']` y `'allowed_origins' => ['https://bingoo.app', 'http://localhost:5173']`. No se usan credenciales, así que `supports_credentials` queda en `false`.

- [ ] **Step 7: Correr los tests para verificar que pasan**

Run: `vendor/bin/pest tests/Feature/SubmitVoicePackTest.php`
Expected: PASS, 7 tests.

- [ ] **Step 8: Verificar la suite completa y el formato**

Run: `vendor/bin/pest && vendor/bin/pint --test`
Expected: todo verde.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "feat(api): recibir envíos de voz con validación y rate limit"
```

---

### Task 4: Endpoint público de listado

**Files:**
- Modify: `~/code/bingo-api/app/Http/Controllers/VoicePackController.php`
- Modify: `~/code/bingo-api/routes/api.php`
- Test: `~/code/bingo-api/tests/Feature/ListVoicePacksTest.php`

**Interfaces:**
- Consumes: `VoicePack` (Task 2).
- Produces: `GET /api/voice-packs` → `{ "data": [{ "id": int, "slug": string, "name": string, "base_url": string }] }`

- [ ] **Step 1: Escribir el test que falla**

`tests/Feature/ListVoicePacksTest.php`:

```php
<?php

use App\Models\VoicePack;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('lista solo las voces aprobadas', function () {
    VoicePack::factory()->create(['status' => VoicePack::STATUS_PENDING, 'name' => 'Pendiente']);
    VoicePack::factory()->create(['status' => VoicePack::STATUS_REJECTED, 'name' => 'Rechazada']);
    VoicePack::factory()->create([
        'status' => VoicePack::STATUS_APPROVED,
        'name' => 'Tía Marta',
        'slug' => 'tia-marta',
    ]);

    $response = $this->getJson('/api/voice-packs');

    $response->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.name', 'Tía Marta')
        ->assertJsonPath('data.0.slug', 'tia-marta')
        ->assertJsonPath('data.0.base_url', 'https://storage.freshwork.dev/bingo/tia-marta');
});

it('nunca expone el correo ni datos de la revisión', function () {
    VoicePack::factory()->create([
        'status' => VoicePack::STATUS_APPROVED,
        'email' => 'secreto@example.com',
        'ip' => '203.0.113.7',
    ]);

    $response = $this->getJson('/api/voice-packs');

    $body = $response->getContent();
    expect($body)->not->toContain('secreto@example.com')
        ->and($body)->not->toContain('203.0.113.7')
        ->and(array_keys($response->json('data.0')))->toBe(['id', 'slug', 'name', 'base_url']);
});

it('devuelve una lista vacía cuando no hay aprobadas', function () {
    $this->getJson('/api/voice-packs')->assertOk()->assertJsonCount(0, 'data');
});

it('ordena por antigüedad de aprobación', function () {
    $vieja = VoicePack::factory()->create([
        'status' => VoicePack::STATUS_APPROVED,
        'reviewed_at' => now()->subDays(3),
        'name' => 'Vieja',
    ]);
    $nueva = VoicePack::factory()->create([
        'status' => VoicePack::STATUS_APPROVED,
        'reviewed_at' => now(),
        'name' => 'Nueva',
    ]);

    $this->getJson('/api/voice-packs')
        ->assertJsonPath('data.0.name', 'Vieja')
        ->assertJsonPath('data.1.name', 'Nueva');
});
```

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `vendor/bin/pest tests/Feature/ListVoicePacksTest.php`
Expected: FAIL — 404, la ruta GET no existe.

- [ ] **Step 3: Implementar**

```php
public function index(): JsonResponse
{
    $packs = Cache::remember('voice-packs.approved', now()->addMinutes(5), function () {
        return VoicePack::approved()
            ->orderBy('reviewed_at')
            ->get()
            ->map(fn (VoicePack $pack) => [
                'id' => $pack->id,
                'slug' => $pack->slug,
                'name' => $pack->name,
                'base_url' => $pack->baseUrl(),
            ])
            ->all();
    });

    return response()->json(['data' => $packs]);
}
```

Ruta: `Route::get('/voice-packs', [VoicePackController::class, 'index']);`

**Importante:** el mapeo a array va DENTRO del `Cache::remember`, no fuera. Cachear modelos Eloquent completos guardaría el correo en el caché; cachear solo los cuatro campos públicos hace imposible que se filtre por ahí.

Agrega también una constante o método para invalidar: `Cache::forget('voice-packs.approved')`, que la Task 5 usa al aprobar y rechazar.

- [ ] **Step 4: Correr los tests para verificar que pasan**

Run: `vendor/bin/pest tests/Feature/ListVoicePacksTest.php`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
vendor/bin/pint
git add -A
git commit -m "feat(api): exponer el listado público de voces aprobadas"
```

---

### Task 5: Publicación, rechazo y correos

**Files:**
- Create: `~/code/bingo-api/app/Actions/PublishVoicePack.php`
- Create: `~/code/bingo-api/app/Actions/RejectVoicePack.php`
- Create: `~/code/bingo-api/app/Mail/VoicePackApproved.php` + `resources/views/mail/voice-pack-approved.blade.php`
- Create: `~/code/bingo-api/app/Mail/VoicePackRejected.php` + `resources/views/mail/voice-pack-rejected.blade.php`
- Test: `~/code/bingo-api/tests/Feature/PublishVoicePackTest.php`

**Interfaces:**
- Consumes: `VoicePack`, `VoiceArchive` (Task 2), la clave de caché de la Task 4.
- Produces:
  - `PublishVoicePack::handle(VoicePack $pack): void` — descomprime el envío y escribe `<slug>/N.webm` en `voices_public`, marca `approved`, setea `reviewed_at`, invalida el caché y envía el correo
  - `RejectVoicePack::handle(VoicePack $pack, string $reason): void` — marca `rejected`, guarda el motivo, invalida el caché y envía el correo

- [ ] **Step 1: Escribir los tests que fallan**

`tests/Feature/PublishVoicePackTest.php`:

```php
<?php

use App\Actions\PublishVoicePack;
use App\Actions\RejectVoicePack;
use App\Mail\VoicePackApproved;
use App\Mail\VoicePackRejected;
use App\Models\VoicePack;
use App\Services\VoiceArchive;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function () {
    Storage::fake('voices_public');
    Storage::fake('voices_private');
    Mail::fake();
});

function pendingPack(array $overrides = []): VoicePack
{
    $path = tempnam(sys_get_temp_dir(), 'zip').'.zip';
    $zip = new ZipArchive();
    $zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE);
    for ($n = 1; $n <= VoiceArchive::TOTAL; $n++) {
        $zip->addFromString("{$n}.webm", "audio-{$n}");
    }
    $zip->close();

    $stored = 'submissions/'.basename($path);
    Storage::disk('voices_private')->put($stored, file_get_contents($path));

    return VoicePack::factory()->create(array_merge([
        'status' => VoicePack::STATUS_PENDING,
        'submission_path' => $stored,
        'slug' => 'tia-marta',
    ], $overrides));
}

it('publica los 75 clips en el bucket público', function () {
    $pack = pendingPack();

    app(PublishVoicePack::class)->handle($pack);

    Storage::disk('voices_public')->assertExists('tia-marta/1.webm');
    Storage::disk('voices_public')->assertExists('tia-marta/75.webm');
    expect(Storage::disk('voices_public')->get('tia-marta/40.webm'))->toBe('audio-40');
    expect(Storage::disk('voices_public')->files('tia-marta'))->toHaveCount(75);
});

it('marca el pack como aprobado y registra la fecha de revisión', function () {
    $pack = pendingPack();

    app(PublishVoicePack::class)->handle($pack);

    expect($pack->fresh()->status)->toBe(VoicePack::STATUS_APPROVED)
        ->and($pack->fresh()->reviewed_at)->not->toBeNull();
});

it('avisa por correo a quien envió la voz', function () {
    $pack = pendingPack(['email' => 'tia@example.com']);

    app(PublishVoicePack::class)->handle($pack);

    Mail::assertSent(VoicePackApproved::class, fn ($mail) => $mail->hasTo('tia@example.com'));
});

it('invalida el caché del listado al publicar', function () {
    Cache::put('voice-packs.approved', ['viejo'], now()->addHour());

    app(PublishVoicePack::class)->handle(pendingPack());

    expect(Cache::get('voice-packs.approved'))->toBeNull();
});

it('no deja archivos a medias si la publicación falla', function () {
    $pack = pendingPack(['submission_path' => 'submissions/no-existe.zip']);

    expect(fn () => app(PublishVoicePack::class)->handle($pack))->toThrow(Exception::class);

    expect($pack->fresh()->status)->toBe(VoicePack::STATUS_PENDING);
    expect(Storage::disk('voices_public')->allFiles())->toBe([]);
    Mail::assertNothingSent();
});

it('rechaza guardando el motivo y avisando por correo', function () {
    $pack = pendingPack(['email' => 'tia@example.com']);

    app(RejectVoicePack::class)->handle($pack, 'Se escucha mucho ruido de fondo.');

    expect($pack->fresh()->status)->toBe(VoicePack::STATUS_REJECTED)
        ->and($pack->fresh()->rejection_reason)->toBe('Se escucha mucho ruido de fondo.')
        ->and($pack->fresh()->reviewed_at)->not->toBeNull();

    Mail::assertSent(VoicePackRejected::class, fn ($mail) => $mail->hasTo('tia@example.com'));
    expect(Storage::disk('voices_public')->allFiles())->toBe([]);
});
```

- [ ] **Step 2: Correr los tests para verificar que fallan**

Run: `vendor/bin/pest tests/Feature/PublishVoicePackTest.php`
Expected: FAIL — no existen las clases de `App\Actions`.

- [ ] **Step 3: Implementar `PublishVoicePack`**

El orden importa: primero se escriben los 75 archivos, y recién cuando todos están arriba se marca el pack como aprobado. Si algo falla a mitad, el pack sigue `pending` y se puede reintentar; lo que no puede pasar es que quede `approved` con clips faltantes, porque eso pone en el selector de todos una voz que enmudece.

```php
public function handle(VoicePack $pack): void
{
    $tmp = tempnam(sys_get_temp_dir(), 'pack').'.zip';

    try {
        // El ZIP vive en S3; ZipArchive necesita un archivo local.
        file_put_contents($tmp, Storage::disk('voices_private')->get($pack->submission_path));

        $written = 0;
        VoiceArchive::extractTo($tmp, function (int $number, string $contents) use ($pack, &$written) {
            Storage::disk('voices_public')->put(
                "{$pack->slug}/{$number}.webm",
                $contents,
                ['visibility' => 'public', 'ContentType' => 'audio/webm'],
            );
            $written++;
        });

        if ($written !== VoiceArchive::TOTAL) {
            throw new \RuntimeException("Se escribieron {$written} clips de ".VoiceArchive::TOTAL.'.');
        }

        $pack->update([
            'status' => VoicePack::STATUS_APPROVED,
            'reviewed_at' => now(),
        ]);
    } finally {
        @unlink($tmp);
    }

    Cache::forget('voice-packs.approved');
    Mail::to($pack->email)->send(new VoicePackApproved($pack));
}
```

El `ContentType` explícito es obligatorio: sin él MinIO sirve los clips como `application/octet-stream` y Safari no los reproduce.

- [ ] **Step 4: Implementar `RejectVoicePack`**

Actualiza estado, motivo y `reviewed_at`; invalida el caché; envía `VoicePackRejected`. No toca ningún bucket.

- [ ] **Step 5: Implementar los mailables y sus plantillas**

`VoicePackApproved` recibe el `VoicePack`. Asunto: `Tu voz ya está en el bingo`. Cuerpo: le cuenta que su voz quedó publicada con el nombre que eligió y que ya aparece en el selector de voces en https://bingoo.app.

`VoicePackRejected` recibe el `VoicePack` y usa su `rejection_reason`. Asunto: `Sobre la voz que enviaste al bingo`. Cuerpo: explica que no se pudo publicar, muestra el motivo, y aclara que puede volver a grabarla y enviarla de nuevo, y que mientras tanto puede seguir usándola en su propio navegador.

Ambos en español de Chile, sin voseo, tono cercano y breve.

- [ ] **Step 6: Correr los tests para verificar que pasan**

Run: `vendor/bin/pest tests/Feature/PublishVoicePackTest.php`
Expected: PASS, 6 tests.

- [ ] **Step 7: Verificar la suite completa**

Run: `vendor/bin/pest && vendor/bin/pint --test`
Expected: todo verde.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(voces): publicar, rechazar y avisar por correo"
```

---

### Task 6: Panel de revisión

**Files:**
- Create: `~/code/bingo-api/app/Http/Middleware/AdminPassword.php`
- Create: `~/code/bingo-api/app/Http/Controllers/AdminController.php`
- Create: `~/code/bingo-api/resources/views/admin/login.blade.php`
- Create: `~/code/bingo-api/resources/views/admin/index.blade.php`
- Create: `~/code/bingo-api/resources/views/admin/show.blade.php`
- Modify: `~/code/bingo-api/routes/web.php`
- Modify: `~/code/bingo-api/bootstrap/app.php` (registrar el alias del middleware)
- Test: `~/code/bingo-api/tests/Feature/AdminPanelTest.php`

**Interfaces:**
- Consumes: `VoicePack` (Task 2), `PublishVoicePack` y `RejectVoicePack` (Task 5).
- Produces: rutas `GET /admin/login`, `POST /admin/login`, `POST /admin/logout`, `GET /admin`, `GET /admin/{pack}`, `POST /admin/{pack}/approve`, `POST /admin/{pack}/reject`.

**Cómo funciona la autenticación:** no hay tabla de usuarios. Un formulario compara la contraseña enviada contra `config('bingo.admin_password')` con `hash_equals` (comparación de tiempo constante, para no filtrar el largo ni el prefijo por diferencia de tiempo) y, si coincide, marca la sesión. El middleware `admin` deja pasar solo con esa marca.

- [ ] **Step 1: Escribir los tests que fallan**

`tests/Feature/AdminPanelTest.php`:

```php
<?php

use App\Models\VoicePack;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function () {
    Storage::fake('voices_public');
    Storage::fake('voices_private');
    Mail::fake();
});

function loggedIn(): static
{
    return test()->withSession(['bingo_admin' => true]);
}

it('redirige al login si no hay sesión', function () {
    $this->get('/admin')->assertRedirect('/admin/login');
    $this->get('/admin/1')->assertRedirect('/admin/login');
});

it('rechaza una contraseña incorrecta', function () {
    $this->post('/admin/login', ['password' => 'incorrecta'])
        ->assertSessionHasErrors('password');

    expect(session()->has('bingo_admin'))->toBeFalse();
});

it('entra con la contraseña correcta', function () {
    $this->post('/admin/login', ['password' => 'test-password'])
        ->assertRedirect('/admin');

    expect(session('bingo_admin'))->toBeTrue();
});

it('lista los pendientes primero', function () {
    VoicePack::factory()->create(['status' => VoicePack::STATUS_APPROVED, 'name' => 'Aprobada']);
    VoicePack::factory()->create(['status' => VoicePack::STATUS_PENDING, 'name' => 'Pendiente']);

    $response = loggedIn()->get('/admin');

    $response->assertOk()->assertSee('Pendiente')->assertSee('Aprobada');
    expect(strpos($response->getContent(), 'Pendiente'))
        ->toBeLessThan(strpos($response->getContent(), 'Aprobada'));
});

it('muestra los 75 clips para escuchar', function () {
    $pack = VoicePack::factory()->create(['status' => VoicePack::STATUS_PENDING]);

    $response = loggedIn()->get("/admin/{$pack->id}");

    $response->assertOk();
    expect(substr_count($response->getContent(), '<audio'))->toBe(75);
});

it('aprueba desde el panel', function () {
    $pack = VoicePack::factory()->create(['status' => VoicePack::STATUS_PENDING]);
    $this->mock(App\Actions\PublishVoicePack::class)
        ->shouldReceive('handle')->once()->with(Mockery::on(fn ($p) => $p->is($pack)));

    loggedIn()->post("/admin/{$pack->id}/approve")->assertRedirect('/admin');
});

it('rechaza desde el panel exigiendo un motivo', function () {
    $pack = VoicePack::factory()->create(['status' => VoicePack::STATUS_PENDING]);

    loggedIn()->post("/admin/{$pack->id}/reject", ['reason' => ''])
        ->assertSessionHasErrors('reason');

    loggedIn()->post("/admin/{$pack->id}/reject", ['reason' => 'Mucho ruido de fondo.'])
        ->assertRedirect('/admin');

    expect($pack->fresh()->status)->toBe(VoicePack::STATUS_REJECTED);
});

it('no deja aprobar dos veces el mismo pack', function () {
    $pack = VoicePack::factory()->create(['status' => VoicePack::STATUS_APPROVED]);

    loggedIn()->post("/admin/{$pack->id}/approve")->assertStatus(409);
});
```

- [ ] **Step 2: Correr los tests para verificar que fallan**

Run: `vendor/bin/pest tests/Feature/AdminPanelTest.php`
Expected: FAIL — las rutas `/admin` no existen.

- [ ] **Step 3: Implementar el middleware**

```php
public function handle(Request $request, Closure $next): Response
{
    if ($request->session()->get('bingo_admin') !== true) {
        return redirect('/admin/login');
    }

    return $next($request);
}
```

Regístralo en `bootstrap/app.php` con alias `admin`.

- [ ] **Step 4: Implementar el controlador**

- `login` (GET) muestra el formulario; si ya hay sesión, redirige a `/admin`.
- `authenticate` (POST) valida `password` requerido y compara con `hash_equals((string) config('bingo.admin_password'), (string) $request->input('password'))`. Si coincide: `$request->session()->regenerate()` y marca `bingo_admin`. Si no: vuelve con error en `password`. Ponle rate limit `throttle:5,1` a esta ruta.
- `logout` (POST) invalida la sesión.
- `index` lista los packs ordenados por estado (pendientes primero) y luego por `created_at` descendente.
- `show` muestra un pack con los 75 `<audio>`. Los clips de un pack pendiente todavía no están en el bucket público, así que la vista los sirve por una ruta propia protegida por el mismo middleware, que lee el ZIP desde `voices_private` y devuelve el clip. Agrega `GET /admin/{pack}/clip/{number}` para eso, con `$number` validado entre 1 y 75.
- `approve` devuelve 409 si el pack no está `pending`; si lo está, llama `PublishVoicePack` y redirige a `/admin` con mensaje de éxito.
- `reject` valida `reason` requerido (mínimo 5 caracteres), devuelve 409 si no está `pending`, llama `RejectVoicePack` y redirige.

Las vistas son Blade simple, sin build de assets: un poco de CSS embebido alcanza. El panel lo usa una sola persona.

- [ ] **Step 5: Correr los tests para verificar que pasan**

Run: `vendor/bin/pest tests/Feature/AdminPanelTest.php`
Expected: PASS, 8 tests.

- [ ] **Step 6: Verificar la suite completa**

Run: `vendor/bin/pest && vendor/bin/pint --test`
Expected: todo verde.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(admin): agregar panel de revisión de voces"
```

---

### Task 7: Empaquetado y despliegue

**Files:**
- Create: `~/code/bingo-api/Dockerfile`
- Create: `~/code/bingo-api/.dockerignore`
- Create: `~/code/bingo-api/.github/workflows/tests.yml`
- Create: `~/code/bingo-api/.github/workflows/build.yml`
- Create: `~/code/bingo-api/README.md`
- Create: `~/code/bingo-api/DEPLOY.md`
- Create: `/Users/gonza/code/k8s-infra/clusters/lab/apps/bingo-api.yaml`
- Modify: `/Users/gonza/code/k8s-infra/clusters/lab/kustomization.yaml`

**Interfaces:**
- Consumes: la app completa (tareas 1-6).
- Produces: imagen `registry.freshwork.dev/bingo-api` y el manifiesto del servicio.

**Importante:** esta tarea **NO** hace `git push` de nada, ni en `bingo-api` ni en `k8s-infra`. Deja los commits locales. El push lo decide una persona, porque un push a `k8s-infra` lo sincroniza ArgoCD a producción automáticamente.

- [ ] **Step 1: Escribir el Dockerfile**

Sigue el patrón de `~/code/laminas-mundial/Dockerfile`, simplificado: esta app no tiene frontend con Vite ni Sentry, así que el builder solo necesita PHP y Composer.

- Builder: `php:8.4-cli-bookworm`, instala `pdo_mysql intl bcmath zip gd opcache`, corre `composer install --no-dev --optimize-autoloader`.
- Runtime: `dunglas/frankenphp:1-php8.4` con `install-php-extensions pdo_mysql intl bcmath zip gd opcache redis`.
- Entrypoint que cachea config, rutas y vistas, y corre las migraciones: agrega `php artisan migrate --force` antes del `exec`. Es una sola instancia; no hay carrera de migraciones.
- `EXPOSE 80`, healthcheck contra `/up`.

- [ ] **Step 2: Escribir los workflows**

`tests.yml`: en push y pull_request, corre `composer install`, `vendor/bin/pest` y `vendor/bin/pint --test`.

`build.yml`: en push a `main`, construye y publica a `registry.freshwork.dev/bingo-api:latest` y `:${SHA::12}`, siguiendo `~/code/laminas-mundial/.github/workflows/build.yml`. Sin los build-args de Sentry.

- [ ] **Step 3: Escribir el manifiesto de Kubernetes**

`clusters/lab/apps/bingo-api.yaml`, siguiendo el patrón de `chiledeayer.yaml` y `laminas-mundial.yaml`:

- `Namespace` `bingo-api`
- `SealedSecret` para el pull secret del registry — **deja un comentario explicando cómo generarlo con `kubeseal`, con el valor sin sellar como TODO explícito para la persona; no inventes un blob sellado.**
- `ExternalSecret` desde Vault (`secret/data/bingo-api`) para: `APP_KEY`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `RESEND_API_KEY`, `ADMIN_PASSWORD`
- `ExternalSecret` para la contraseña de la base
- `Deployment` con 1 réplica, variables de entorno `DB_CONNECTION=mariadb`, `DB_HOST=mariadb-cluster-primary.mariadb.svc.cluster.local`, `DB_PORT=3306`, `DB_DATABASE=bingo_api`, `DB_USERNAME=bingo_api`, `APP_ENV=production`, `APP_URL=https://api.bingoo.app`, más las de S3 y correo. Requests y limits modestos.
- `Service` puerto 80
- `Ingress` para `api.bingoo.app` con el mismo `annotations` de cert-manager que usan los otros

Agrega el archivo a `clusters/lab/kustomization.yaml`.

- [ ] **Step 4: Escribir `DEPLOY.md` con los pasos manuales**

Esto es lo que una persona tiene que hacer a mano antes de que el servicio levante. Documenta cada uno con el comando exacto:

1. Crear el bucket privado `bingo-submissions` en MinIO y unas credenciales con acceso a ese bucket y al bucket `bingo`.
2. Crear la base `bingo_api` y su usuario en el cluster MariaDB.
3. Cargar los secretos en Vault: `vault kv put secret/bingo-api APP_KEY=... AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... RESEND_API_KEY=... ADMIN_PASSWORD=...` (con `APP_KEY` generado por `php artisan key:generate --show`).
4. Sellar el pull secret del registry con `kubeseal` y pegarlo en el manifiesto.
5. Crear el registro DNS `api.bingoo.app` en Cloudflare apuntando al ingress, con proxy activado.
6. Crear el repo en GitHub y configurar los secrets `REGISTRY_USERNAME` y `REGISTRY_PASSWORD`.
7. Recién ahí, pushear `k8s-infra`.

- [ ] **Step 5: Escribir el README**

Qué es el servicio, cómo correrlo local (`php artisan serve`, sqlite), cómo correr los tests, y un puntero a `DEPLOY.md`.

- [ ] **Step 6: Verificar que la imagen construye**

Run: `docker build -t bingo-api:test ~/code/bingo-api`
Expected: build exitoso. Si Docker no está disponible en la máquina, dilo en tu informe y sigue — no es bloqueante para el resto del plan.

- [ ] **Step 7: Commit (sin push)**

```bash
cd ~/code/bingo-api && git add -A && git commit -m "chore: agregar dockerfile, ci y documentación de despliegue"
cd ~/code/k8s-infra && git add -A && git commit -m "feat(bingo-api): agregar manifiesto del servicio de voces"
```

---

### Task 8: Página de términos en la SPA

**Files:**
- Create: `/Users/gonza/code/bingo/src/views/TermsView.vue`
- Modify: `/Users/gonza/code/bingo/src/router/index.ts`
- Modify: `/Users/gonza/code/bingo/src/seo/routes.ts`
- Test: `/Users/gonza/code/bingo/src/views/__tests__/TermsView.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces: ruta `/terminos` con nombre `terms`.

**Contexto del repo:** `src/seo/routes.ts` es la fuente única de metadata por ruta y **hay un test que falla si el router y `ROUTE_SEO` se desincronizan**. Agregar la ruta obliga a agregar su entrada ahí. Mira las entradas existentes para copiar la forma exacta (title, description, keywords, imagen OG, FAQ, HowTo, copy del body).

**Sobre la imagen OG:** las demás rutas tienen una imagen propia en `public/og/`. Para `/terminos`, reutiliza `bingoo-og.png` (la de la home) en vez de inventar una: es una página legal, no algo que se comparta.

- [ ] **Step 1: Escribir el test que falla**

`src/views/__tests__/TermsView.test.ts`, montando con el mismo patrón de `BoardView.test.ts` (`createUnhead` + `headSymbol` + router de memoria):

```ts
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createUnhead, headSymbol } from '@unhead/vue'
import TermsView from '../TermsView.vue'

function mountView() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/terminos', component: TermsView }],
  })
  return mount(TermsView, {
    global: { plugins: [router], provide: { [headSymbol]: createUnhead() } },
  })
}

describe('TermsView', () => {
  it('declara la versión vigente de los términos', () => {
    expect(mountView().text()).toContain('Versión 1')
  })

  it('explica la cesión de uso de la grabación', () => {
    const texto = mountView().text()
    expect(texto).toContain('gratuita')
    expect(texto).toContain('indefinida')
  })

  it('explica para qué se usa el correo', () => {
    expect(mountView().text()).toContain('correo')
  })
})
```

- [ ] **Step 2: Correr el test para verificar que falla**

Run: `npx vitest run src/views/__tests__/TermsView.test.ts`
Expected: FAIL — no existe `TermsView.vue`.

- [ ] **Step 3: Escribir la vista**

Texto en español de Chile, sin voseo, redactado para que lo entienda cualquiera. Tiene que decir, con encabezados claros:

- **Versión 1** y la fecha desde la que rige.
- Que quien envía declara que la voz es suya y que grabó los audios.
- Que cede su uso en Bingoo de forma **gratuita**, **indefinida** y para cualquier persona que use la aplicación, sin recibir pago ni reclamar derechos sobre ella después.
- Que la grabación se publica con el nombre que la persona eligió, y que ese nombre queda visible para todos.
- Que el **correo** se usa únicamente para avisarle si su voz fue aprobada o rechazada, que no se publica y no se comparte.
- Que Bingoo puede rechazar o retirar una voz en cualquier momento, sin explicación.
- Un contacto para pedir que se retire una voz ya publicada.

Al final, una nota visible: **este texto es un borrador y falta que lo revise un abogado**. Sácala cuando ese sea el caso.

- [ ] **Step 4: Registrar la ruta y su SEO**

En `src/router/index.ts`:

```ts
{
  path: '/terminos',
  name: 'terms',
  component: TermsView,
},
```

En `src/seo/routes.ts`, agrega la entrada de `/terminos` con la misma forma que las demás.

- [ ] **Step 5: Correr los tests para verificar que pasan**

Run: `npm test`
Expected: PASS, incluido el test que valida que `ROUTE_SEO` y el router estén sincronizados.

- [ ] **Step 6: Verificar tipos y build**

Run: `npm run type-check && npm run build`
Expected: verde, y el plugin de SEO reporta 5 rutas prerenderizadas en vez de 4.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(terminos): agregar página de términos de uso de las voces"
```

---

### Task 9: Envío de la voz y lista remota en la SPA

**Files:**
- Create: `/Users/gonza/code/bingo/src/composables/useVoiceSubmission.ts`
- Modify: `/Users/gonza/code/bingo/src/composables/useBingoAudio.ts`
- Modify: `/Users/gonza/code/bingo/src/views/RecordView.vue`
- Modify: `/Users/gonza/code/bingo/env.d.ts`
- Test: `/Users/gonza/code/bingo/src/composables/__tests__/useVoiceSubmission.test.ts`
- Test: modificar `/Users/gonza/code/bingo/src/composables/__tests__/useBingoAudio.test.ts`

**Interfaces:**
- Consumes: `useVoiceLibrary` (`exportVoiceZip`, `localVoices`), `DRAFT_VOICE_ID`, `remoteSpeakers`.
- Produces:
  - `useVoiceSubmission()` con `submit(name, email, voiceId): Promise<void>`, `status: Ref<'idle'|'sending'|'sent'|'error'>`, `errorMessage: Ref<string>`, `reset(): void` (vuelve a `'idle'` y limpia el mensaje; los tests lo usan entre casos porque el estado es de módulo)
  - `useBingoAudio` gana `fetchRemoteVoices(): Promise<void>` y su `speakers` pasa a ser: las cinco fijas + las que devuelve la API + las locales completas

**URL de la API:** `import.meta.env.VITE_API_URL`, con `'https://api.bingoo.app'` como default. Decláralo en `env.d.ts`.

- [ ] **Step 1: Escribir el test que falla**

`src/composables/__tests__/useVoiceSubmission.test.ts`. Mockea `fetch` con `vi.stubGlobal`. Casos:

```ts
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { useVoiceSubmission } from '../useVoiceSubmission'
import { useVoiceLibrary } from '../useVoiceLibrary'
import { closeDb, DRAFT_VOICE_ID } from '../voiceStorage'
import { buildVoiceZip, TOTAL_NUMBERS } from '../voiceZip'

function blobFor(text: string): Blob {
  return new Blob([text], { type: 'audio/webm;codecs=opus' })
}

async function wipe() {
  useVoiceSubmission().reset()
  useVoiceLibrary().resetForTests()
  closeDb()
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('bingo-voices')
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

async function seedFullDraft() {
  const lib = useVoiceLibrary()
  for (let n = 1; n <= TOTAL_NUMBERS; n++) await lib.saveDraftClip(n, blobFor(`n${n}`))
}

describe('useVoiceSubmission', () => {
  beforeEach(wipe)
  afterEach(() => vi.unstubAllGlobals())

  it('envía nombre, correo, aceptación de términos y el zip', async () => {
    await seedFullDraft()
    let capturado: FormData | null = null
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      capturado = init.body as FormData
      return new Response(JSON.stringify({ data: { status: 'pending' } }), { status: 201 })
    }))

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(sub.status.value).toBe('sent')
    expect(capturado!.get('name')).toBe('Tía Marta')
    expect(capturado!.get('email')).toBe('tia@example.com')
    expect(capturado!.get('terms_accepted')).toBe('1')
    expect(capturado!.get('zip')).toBeInstanceOf(Blob)
  })

  it('reporta el error de validación que devuelve la API', async () => {
    await seedFullDraft()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ message: 'Datos inválidos', errors: { zip: ['Al ZIP le faltan los números: 3'] } }),
      { status: 422 },
    )))

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(sub.status.value).toBe('error')
    expect(sub.errorMessage.value).toContain('3')
  })

  it('avisa cuando se superó el límite de envíos', async () => {
    await seedFullDraft()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429 })))

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(sub.status.value).toBe('error')
    expect(sub.errorMessage.value).toContain('Enviaste')
  })

  it('avisa cuando no hay conexión sin perder la grabación', async () => {
    await seedFullDraft()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(sub.status.value).toBe('error')
    expect(sub.errorMessage.value).toContain('conexión')
    // La voz sigue completa en el navegador: enviar no destruye nada.
    await useVoiceLibrary().refresh()
    expect(useVoiceLibrary().draftNumbers.value).toHaveLength(TOTAL_NUMBERS)
  })

  it('no envía una voz incompleta', async () => {
    await useVoiceLibrary().saveDraftClip(1, blobFor('uno'))
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const sub = useVoiceSubmission()
    await sub.submit('Tía Marta', 'tia@example.com', DRAFT_VOICE_ID)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(sub.status.value).toBe('error')
  })
})
```

Para `useBingoAudio`, agrega a su archivo de test existente:

```ts
it('suma las voces que devuelve la api a las cinco fijas', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
    data: [{ id: 1, slug: 'tia-marta', name: 'Tía Marta', base_url: 'https://storage.freshwork.dev/bingo/tia-marta' }],
  }), { status: 200 })))

  const { fetchRemoteVoices, speakers } = useBingoAudio()
  await fetchRemoteVoices()

  expect(speakers.value.map((s) => s.id)).toContain('tia-marta')
  expect(speakers.value.filter((s) => s.kind === 'remote')).toHaveLength(6)
  vi.unstubAllGlobals()
})

it('se queda con las cinco fijas si la api falla', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))

  const { fetchRemoteVoices, speakers } = useBingoAudio()
  await fetchRemoteVoices()

  expect(speakers.value.filter((s) => s.kind === 'remote')).toHaveLength(5)
  vi.unstubAllGlobals()
})
```

- [ ] **Step 2: Correr los tests para verificar que fallan**

Run: `npx vitest run src/composables/__tests__/useVoiceSubmission.test.ts src/composables/__tests__/useBingoAudio.test.ts`
Expected: FAIL — no existe `useVoiceSubmission` ni `fetchRemoteVoices`.

- [ ] **Step 3: Implementar `useVoiceSubmission`**

Estado singleton a nivel de módulo, igual que el resto de los composables del repo. `submit`:

1. Verifica que la voz tenga los 75 clips leyendo `localVoices`; si no, deja `status` en `'error'` con `No puedes enviar una voz incompleta. Te faltan números por grabar.` y no llama a la API.
2. Arma el ZIP con `exportVoiceZip(voiceId)`.
3. Hace `POST` con `FormData` a `${VITE_API_URL}/api/voice-packs`.
4. Mapea la respuesta a mensajes:
   - 201 → `status = 'sent'`
   - 422 → primer error de `errors` (el de `zip` si existe, si no el primero que haya)
   - 429 → `Enviaste varias voces seguidas. Espera un rato antes de intentar de nuevo.`
   - otro código → `No pudimos enviar tu voz. Intenta de nuevo en un rato.`
   - excepción de red → `No pudimos enviar tu voz: revisa tu conexión. Tu grabación sigue guardada acá.`

**Enviar nunca borra nada del navegador.** La voz queda igual de completa después de un envío exitoso o fallido.

- [ ] **Step 4: Implementar `fetchRemoteVoices` en `useBingoAudio`**

Un `ref` de módulo con las voces que llegaron de la API. `speakers` pasa a ser `[...remoteSpeakers, ...apiSpeakers, ...localesCompletas]`. `fetchRemoteVoices` hace el GET, y ante **cualquier** error deja la lista de la API vacía sin lanzar: el juego tiene que sonar igual.

Filtra del resultado cualquier slug que ya esté en `remoteSpeakers`, para que un pack mal creado no duplique una voz del selector.

Llama a `fetchRemoteVoices()` una vez al inicializar el módulo, junto al `library.refresh()` que ya está.

- [ ] **Step 5: Agregar el formulario de envío a `RecordView`**

Debajo de la sección de importar, visible solo cuando el borrador está completo (75/75):

- Título: `Comparte tu voz con todos`
- Explicación: `Si la envías, la revisamos y, si queda buena, cualquiera va a poder elegirla en su bingo.`
- Campos: nombre de la voz (precargado con el nombre del borrador), correo
- Checkbox obligatorio: `Confirmo que la voz es mía y acepto los` + enlace a `/terminos` con el texto `términos de uso`
- Botón `Enviar mi voz`, deshabilitado mientras `status === 'sending'` o falte aceptar los términos
- Al quedar en `'sent'`: `¡Gracias! Tu voz quedó en revisión. Te avisamos por correo cuando la publiquemos.`
- Al quedar en `'error'`: mostrar `errorMessage`

Agrega un test a `RecordView.test.ts` que verifique que el formulario no aparece con una voz incompleta y sí aparece con los 75.

- [ ] **Step 6: Declarar la variable de entorno**

En `env.d.ts`:

```ts
interface ImportMetaEnv {
  readonly VITE_API_URL?: string
}
```

- [ ] **Step 7: Correr todo**

Run: `npm test && npm run type-check && npm run build`
Expected: los tres verdes.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(voces): permitir enviar la voz propia para publicarla"
```
