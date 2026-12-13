import { useT } from '../i18n/useT'

/**
 * The aircraft loading bar and its line, centred over the page or the 3D view. The hangar shows it from
 * the tap on Explore, the route shell while the explorer's code arrives, and the explorer until the
 * model is drawn. It loads no 3D code, so all three can use it.
 */
export function LoadingBar({ progress, slow = false, className }: { progress: number; slow?: boolean; className?: string }) {
  const t = useT()
  return (
    <div className={className ? `loading ${className}` : 'loading'}>
      <div className="loading-bar" role="progressbar" aria-label={t('loading')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
        <span style={{ width: `${progress}%` }} />
      </div>
      <p role="status">{t(slow ? 'loadingSlow' : 'loading')}</p>
    </div>
  )
}
