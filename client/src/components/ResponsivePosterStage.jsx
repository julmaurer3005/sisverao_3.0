import React, { useEffect, useRef, useState } from 'react';

export default function ResponsivePosterStage({ baseWidth = 640, children }) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);
  const [scale, setScale] = useState(1);
  const [contentHeight, setContentHeight] = useState(null);

  useEffect(() => {
    const updateMetrics = () => {
      if (outerRef.current) {
        const availableWidth = outerRef.current.clientWidth || baseWidth;
        setScale(Math.min(1, availableWidth / baseWidth));
      }
      if (innerRef.current) {
        setContentHeight(innerRef.current.offsetHeight);
      }
    };

    updateMetrics();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateMetrics);
      if (outerRef.current) ro.observe(outerRef.current);
      if (innerRef.current) ro.observe(innerRef.current);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateMetrics);
    return () => window.removeEventListener('resize', updateMetrics);
  }, [baseWidth]);

  return (
    <div
      ref={outerRef}
      style={{
        width: '100%',
        maxWidth: `${baseWidth}px`,
        height: contentHeight ? `${Math.ceil(contentHeight * scale)}px` : 'auto',
        position: 'relative',
        overflow: 'hidden'
      }}
    >
      <div
        ref={innerRef}
        style={{
          width: `${baseWidth}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left'
        }}
      >
        {children}
      </div>
    </div>
  );
}
