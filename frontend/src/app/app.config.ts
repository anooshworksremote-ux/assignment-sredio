import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

// AG Grid v33 requires explicit module registration.
import { ModuleRegistry, AllCommunityModule } from 'ag-grid-community';
// AG Charts v13 has its own (separate) module registry.
import {
  ModuleRegistry as ChartsModuleRegistry,
  AllCommunityModule as AllChartsCommunityModules,
} from 'ag-charts-community';

import { routes } from './app.routes';

ModuleRegistry.registerModules([AllCommunityModule]);
// AllChartsCommunityModules is already an array of module definitions.
ChartsModuleRegistry.registerModules(AllChartsCommunityModules);

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(withFetch()),
    provideAnimationsAsync(),
  ],
};
