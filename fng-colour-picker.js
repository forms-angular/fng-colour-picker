(function () {
  'use strict';

  var fngColourPickerModule = angular.module('fng.colourPicker', ['color.picker']);
  var nextInstanceId = 0;

  var TINYCOLOR_FORMATS = {
    rgb: 'toRgbString',
    hex: 'toHex',
    hex8: 'toHex8',
    hexstring: 'toHexString',
    hex8string: 'toHex8String',
    hsv: 'toHsvString',
    hsl: 'toHslString'
  };

  function toCamelCase(str) {
    return str.replace(/-([a-z])/g, function (_, c) {
      return c.toUpperCase();
    });
  }

  function camelCaseKeys(obj) {
    var result = {};
    if (!obj) {
      return result;
    }
    Object.keys(obj).forEach(function (key) {
      result[toCamelCase(key)] = obj[key];
    });
    return result;
  }

  function formatColour(parsed, options) {
    var format = (options.format || 'hsl').toLowerCase();
    var method = TINYCOLOR_FORMATS[format] || 'toHslString';
    var value = parsed[method]();
    if (/hex/i.test(format)) {
      value = options.case === 'lower' ? value.toLowerCase() : value.toUpperCase();
    }
    return value;
  }

  fngColourPickerModule.controller('FngColourPickerCtrl', ['$scope', function ($scope) {
    $scope.fngColourPickerOptions = $scope.fngColourPickerOptions || {};
    $scope.fngColourPickerApi = $scope.fngColourPickerApi || {};
  }])
    .directive('fngColourPicker', ['$compile', '$parse', 'PluginHelperService',
      function ($compile, $parse, PluginHelperService) {
        return {
          restrict: 'E',
          replace: true,
          priority: 1,
          controller: 'FngColourPickerCtrl',
          link: function (scope, element, attrs) {
            var template;
            var modelString;
            var processedAttrs = PluginHelperService.extractFromAttr(attrs, 'fngColourPicker', scope);
            var overriddenDefaults = {
              alpha: false,
              swatchOnly: true,
              placeholder: 'Select colour'
            };
            var directiveOptions = camelCaseKeys(processedAttrs.directiveOptions);
            var options = Object.assign({}, overriddenDefaults, directiveOptions);

            if (processedAttrs.info.readonly === true || processedAttrs.options.viewform) {
              options.disabled = true;
            } else if (typeof processedAttrs.info.readonly === 'string') {
              scope.$watch(processedAttrs.info.readonly, function (val) {
                options.disabled = !!val;
              });
            }

            var instanceKey = 'cp_' + (++nextInstanceId);
            scope.fngColourPickerOptions = scope.fngColourPickerOptions || {};
            scope.fngColourPickerApi = scope.fngColourPickerApi || {};
            scope.fngColourPickerOptions[instanceKey] = options;
            scope.fngColourPickerApi[instanceKey] = {};

            template = PluginHelperService.buildInputMarkup(
              scope,
              attrs,
              {
                processedAttrs: processedAttrs
              },
              function (buildingBlocks) {
                modelString = buildingBlocks.modelString;
                return '<color-picker title="Click to select colour from grid, Ctrl+Click to type a colour code (hex, RGB, HSL or name)" ' +
                  'options="fngColourPickerOptions[\'' + instanceKey + '\']" ' +
                  'api="fngColourPickerApi[\'' + instanceKey + '\']" ' +
                  buildingBlocks.common + '></color-picker>';
              }
            );
            var compiled = $compile(template)(scope);

            var activePopover = null;

            function closePopover() {
              if (activePopover && activePopover.parentNode) {
                activePopover.parentNode.removeChild(activePopover);
              }
              activePopover = null;
            }

            function openTextInputPopover(wrapper) {
              closePopover();
              var api = scope.fngColourPickerApi[instanceKey];
              if (api && typeof api.close === 'function') {
                api.close();
              }

              var popover = document.createElement('div');
              popover.className = 'fng-colour-picker-text-popover';
              popover.style.cssText = 'position:absolute;left:0;top:100%;margin-top:4px;z-index:99999;background:#fff;' +
                'border:1px solid #ccc;border-radius:4px;padding:6px;box-shadow:0 2px 8px rgba(0,0,0,0.2);width:17em;';

              var input = document.createElement('input');
              input.type = 'text';
              input.className = 'form-control input-sm fng-colour-picker-text-input';
              input.placeholder = 'e.g. #336699 or hsl(210, 50%, 40%)';
              var currentVal = modelString ? $parse(modelString)(scope) : '';
              input.value = currentVal || '';

              popover.appendChild(input);
              wrapper.appendChild(popover);
              activePopover = popover;

              var closed = false;

              function commitAndClose() {
                if (closed) {
                  return;
                }
                closed = true;
                var raw = input.value.trim();
                if (raw && typeof tinycolor === 'function') {
                  var parsed = tinycolor(raw);
                  if (parsed.isValid()) {
                    var formatted = formatColour(parsed, options);
                    var applyChange = function () {
                      var cpEl = angular.element(compiled[0].querySelector('color-picker') || compiled[0]);
                      var ngModelCtrl = cpEl.controller('ngModel');
                      if (ngModelCtrl) {
                        ngModelCtrl.$setViewValue(formatted);
                        ngModelCtrl.$render();
                        ngModelCtrl.$setTouched();
                      } else if (modelString) {
                        $parse(modelString).assign(scope, formatted);
                      }
                    };
                    if (!scope.$$phase && !scope.$root.$$phase) {
                      scope.$apply(applyChange);
                    } else {
                      applyChange();
                    }
                  }
                }
                closePopover();
              }

              input.addEventListener('input', function () {
                var raw = input.value.trim();
                var invalid = raw !== '' && typeof tinycolor === 'function' && !tinycolor(raw).isValid();
                input.style.borderColor = invalid ? '#a94442' : '';
              });

              input.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.keyCode === 13) {
                  event.preventDefault();
                  commitAndClose();
                } else if (event.key === 'Escape' || event.keyCode === 27) {
                  event.preventDefault();
                  event.stopPropagation();
                  closed = true;
                  closePopover();
                }
              });

              input.addEventListener('blur', commitAndClose);

              input.focus();
              input.select();
            }

            // Capture-phase listener so Ctrl+Click / Cmd+Click on the swatch opens the direct-entry input
            // instead of the colour-grid popup.
            var rootEl = compiled[0];
            if (rootEl && rootEl.addEventListener) {
              rootEl.addEventListener('click', function (event) {
                if (options.disabled || (!event.ctrlKey && !event.metaKey)) {
                  return;
                }
                var target = event.target;
                if (target && target.classList && target.classList.contains('color-picker-swatch')) {
                  event.preventDefault();
                  event.stopPropagation();
                  var wrapper = rootEl.querySelector('.color-picker-wrapper') || rootEl;
                  openTextInputPopover(wrapper);
                }
              }, true);
            }

            scope.$on('$destroy', closePopover);
            element.replaceWith(compiled);
          }
        };
      }]
    );
})();