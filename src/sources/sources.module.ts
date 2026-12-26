// Les sources publiques, pour le worker et la CLI seulement (le lint l'interdit ailleurs). En
// `ARDHA_SOURCES=recorded`, les réponses viennent de `fixtures/http` : aucun appel à Internet ; en
// `record`, les réponses réelles y sont enregistrées au passage.
import { Module } from '@nestjs/common';

import { CONFIG, type Config } from '../config/config.ts';
import { Cadastre } from './cadastre.ts';
import { Communes } from './communes.ts';
import { Geocoding } from './geocoding.ts';
import { Http, LiveHttp, RecordedHttp, RecordingHttp } from './http.ts';
import { Tiles } from './tiles.ts';
import { Elevation } from './elevation.ts';
import { FloodHeights } from './flood-heights.ts';
import { Georisques } from './georisques.ts';
import { Hydrants } from './hydrants.ts';
import { GeoDvf } from './dvf.ts';
import { Dido } from './dido.ts';
import { Insee } from './insee.ts';
import { Gpu } from './gpu.ts';
import { RegulationPdf } from './regulation.ts';
import { RuleModel } from './rule-model.ts';

@Module({
  providers: [
    {
      provide: Http,
      inject: [CONFIG],
      useFactory: (c: Config): Http => {
        if (c.ARDHA_SOURCES === 'recorded') return new RecordedHttp(c.FIXTURES_DIR);
        if (c.ARDHA_SOURCES === 'record') return new RecordingHttp(new LiveHttp(), c.FIXTURES_DIR);
        return new LiveHttp();
      },
    },
    { provide: Geocoding, inject: [Http], useFactory: (http: Http) => new Geocoding(http) },
    { provide: Communes, inject: [Http], useFactory: (http: Http) => new Communes(http) },
    { provide: Cadastre, inject: [Http], useFactory: (http: Http) => new Cadastre(http) },
    { provide: Tiles, inject: [Http], useFactory: (http: Http) => new Tiles(http) },
    { provide: Georisques, inject: [Http, CONFIG], useFactory: (http: Http, c: Config) => new Georisques(http, c.GEORISQUES_TOKEN) },
    { provide: FloodHeights, inject: [Http], useFactory: (http: Http) => new FloodHeights(http) },
    { provide: Elevation, inject: [Http], useFactory: (http: Http) => new Elevation(http) },
    { provide: Hydrants, inject: [Http], useFactory: (http: Http) => new Hydrants(http) },
    { provide: GeoDvf, inject: [Http], useFactory: (http: Http) => new GeoDvf(http) },
    { provide: Dido, inject: [Http], useFactory: (http: Http) => new Dido(http) },
    { provide: Insee, inject: [Http], useFactory: (http: Http) => new Insee(http) },
    { provide: Gpu, inject: [Http], useFactory: (http: Http) => new Gpu(http) },
    { provide: RegulationPdf, inject: [Http], useFactory: (http: Http) => new RegulationPdf(http) },
    { provide: RuleModel, inject: [CONFIG], useFactory: (c: Config) => new RuleModel({ baseUrl: c.ARDHA_SOURCES === 'recorded' ? undefined : c.LLM_BASE_URL, model: c.LLM_MODEL, apiKey: c.LLM_API_KEY }) },
  ],
  exports: [Http, Geocoding, Communes, Cadastre, Tiles, Georisques, FloodHeights, Elevation, Hydrants, GeoDvf, Dido, Insee, Gpu, RegulationPdf, RuleModel],
})
export class SourcesModule {}
