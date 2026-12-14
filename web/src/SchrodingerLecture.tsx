import type { SceneIndex } from "./content/en";
import { TopBar } from "./components/TopBar";
import { SceneMenu } from "./components/SceneMenu";
import { PlaybackControls } from "./components/PlaybackControls";
import { ProbabilityControls } from "./components/ProbabilityControls";
import { SceneAnnotations } from "./components/SceneAnnotations";
import { usePresentation } from "./hooks/usePresentation";
import { Stage } from "./scenes/Stage";
import { PotentialEditor } from "./components/PotentialEditor";
import { SurfaceRotation } from "./components/SurfaceRotation";
import { SimulationControls } from "./components/SimulationControls";
import { SlitControls } from "./components/SlitControls";
import { Icon } from "./components/Icon";
import { useCopy, useUi } from "./content/i18n";

export function SchrodingerLecture({ scene }: { scene?: SceneIndex } = {}) {
  const en = useCopy(),
    ui = useUi();
  const lecture = usePresentation(scene);
  const embedded = scene !== undefined;
  const simulationControls = lecture.scene >= 5 && (
    <SimulationControls
      endTime={lecture.endTime}
      onEndTime={lecture.changeEndTime}
      onResetView={lecture.resetView}
    />
  );
  return (
    <div
      className={`presentation ${embedded ? "embedded-scene embedded-quantum" : ""}`}
    >
      <TopBar
        fullscreen={lecture.fullscreen}
        onFullscreen={() => void lecture.toggleFullscreen()}
      />
      <main className={`lecture scene-${lecture.scene}`}>
        <Stage
          scene={lecture.scene}
          running={lecture.running}
          reset={lecture.reset}
          density={lecture.density}
          camera={lecture.camera}
          endTime={lecture.endTime}
          slitWidth={lecture.slitWidth}
          potential={lecture.potential}
          editing={lecture.editing}
          samples={lecture.samples}
          onTime={lecture.onTime}
          onComplete={lecture.onComplete}
        />
        {lecture.scene === 6 && (
          <PotentialEditor
            potential={lecture.potential}
            camera={lecture.camera}
            onCamera={lecture.setCamera}
            tool={lecture.tool}
            onTool={lecture.setTool}
            onChange={lecture.setPotential}
            onStart={lecture.beginDrawing}
            onEnd={lecture.endDrawing}
          />
        )}
        {lecture.scene === 5 && (
          <SurfaceRotation
            camera={lecture.camera}
            onCamera={lecture.setCamera}
          />
        )}
        <SceneAnnotations scene={lecture.scene} density={lecture.density} />
      </main>
      <footer className="lecture-footer">
        <PlaybackControls
          scene={lecture.scene}
          running={lecture.running}
          time={lecture.time}
          onPlay={lecture.togglePlay}
          onReset={lecture.restart}
        />
        {embedded && simulationControls}
        <nav className="scene-navigation" aria-label={ui.progression}>
          <button
            className="icon-button"
            disabled={lecture.scene === 0}
            onClick={() => lecture.navigate(lecture.scene - 1)}
            aria-label={en.previous}
          >
            <Icon name="previous" />
          </button>
          <div className="scene-progress">
            {en.scenes.map((scene, index) => (
              <button
                key={scene.id}
                className={index < lecture.scene ? "is-complete" : ""}
                aria-current={index === lecture.scene ? "step" : undefined}
                aria-label={`${ui.scene} ${index + 1}: ${scene.nav}`}
                title={scene.nav}
                onClick={() => lecture.navigate(index)}
              >
                <span />
              </button>
            ))}
          </div>
          <button
            className="next-scene"
            disabled={lecture.scene === en.scenes.length - 1}
            onClick={() => lecture.navigate(lecture.scene + 1)}
            aria-label={en.next}
          >
            {ui.nextScene}
            <Icon name="next" />
          </button>
        </nav>
        <SceneMenu scene={lecture.scene} onSelect={lecture.navigate} />
      </footer>
      {lecture.scene === 2 && (
        <ProbabilityControls
          density={lecture.density}
          onDensity={lecture.chooseDensity}
          onSample={lecture.sample}
        />
      )}
      {lecture.scene === 5 && (
        <SlitControls
          width={lecture.slitWidth}
          onWidth={lecture.changeSlitWidth}
        />
      )}
      {!embedded && simulationControls}
    </div>
  );
}
